// Free Game Claimer — background script (service worker in Chrome, event page in Firefox).
import {
  STORES,
  STORE_ORDER,
  INTERVALS,
  MAX_ATTEMPTS,
  RETRY_AFTER_MS,
  LOGIN_BACKOFF_MS,
  EPIC_PAUSE_MS,
  FAB_PAUSE_MS,
  PRIME_DESTINATIONS,
  originsFor,
  isStoreUrl,
  safeRedeemUrl,
  safeImage,
  safeLink,
  sanitizeSettings,
} from './shared/constants.js';
import { discover } from './stores.js';

const api = globalThis.browser ?? globalThis.chrome;
const ALARM_PERIODIC = 'fgc-check';
const ALARM_SOON = 'fgc-soon';
const local = /** @type {FgcStorageArea} */ (api.storage.local);
const IS_FIREFOX = typeof (/** @type {any} */ (api.runtime).getBrowserInfo) === 'function';
const session = api.storage.session ?? null;

/* --------------------------------------------------------------- storage */

const mergeSettings = (saved) => sanitizeSettings(saved);

async function getAll() {
  const s = await local.get(null);
  return {
    settings: mergeSettings(s.settings),
    games: s.games || {},
    claimed: s.claimed || {},
    attempts: s.attempts || {},
    storeStatus: s.storeStatus || {},
    ignored: s.ignored || {},
    codes: s.codes || [],
    seen: s.seen || {},
    lastRun: s.lastRun || null,
  };
}

const patch = (obj) => local.set(obj);

// Log writes are read-modify-write on storage: run them one at a time, or two lines
// arriving together (e.g. a page script's note and its "needs you") lose one.
let logQueue = Promise.resolve();
function log(msg, level = 'info') {
  console[level === 'error' ? 'warn' : 'log']('[FGC]', msg);
  const entry = { at: Date.now(), level, msg: String(msg).slice(0, 500) };
  logQueue = logQueue
    .then(async () => {
      const { log: entries = [] } = await local.get('log');
      entries.push(entry);
      await local.set({ log: entries.slice(-300) });
    })
    .catch(() => {});
  return logQueue;
}

async function updateStoreStatus(store, status, message = '') {
  const { storeStatus = {} } = await local.get('storeStatus');
  storeStatus[store] = { status, message, at: Date.now() };
  await local.set({ storeStatus });
}

/* -------------------------------------------------------------- schedule */

function nextDailyTime(hour) {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  if (d.getTime() <= Date.now() + 60_000) d.setDate(d.getDate() + 1);
  return d.getTime();
}

async function setupAlarm(settings, { reset = false } = {}) {
  const minutes = INTERVALS[settings.interval]?.minutes || 0;
  const existing = await api.alarms.get(ALARM_PERIODIC);
  if (!minutes) {
    if (existing) await api.alarms.clear(ALARM_PERIODIC);
    return;
  }
  if (settings.interval === 'daily') {
    const hour = Number(settings.dailyHour) || 0;
    const sameHour = existing && new Date(existing.scheduledTime).getHours() === hour;
    if (existing && existing.periodInMinutes === 1440 && sameHour && !reset) return;
    await api.alarms.create(ALARM_PERIODIC, { when: nextDailyTime(hour), periodInMinutes: 1440 });
    return;
  }
  if (existing && existing.periodInMinutes === minutes && !reset) return;
  await api.alarms.create(ALARM_PERIODIC, { delayInMinutes: minutes, periodInMinutes: minutes });
}

const runSoon = (delayMinutes = 1) => api.alarms.create(ALARM_SOON, { delayInMinutes: delayMinutes });

api.runtime.onInstalled.addListener(async ({ reason }) => {
  const { settings } = await getAll();
  await patch({ settings });
  await setupAlarm(settings, { reset: true });
  // Leave time to log in to the stores before the first automatic check.
  if (reason === 'install') await runSoon(10);
  updateBadge();
});

api.runtime.onStartup.addListener(async () => {
  const { settings } = await getAll();
  await setupAlarm(settings);
  if (settings.interval !== 'manual' && (settings.runOnStartup || settings.interval === 'startup')) await runSoon(1);
});

// At browser start an overdue periodic alarm and the startup run ('fgc-soon', 1 min)
// both fire; a quick first run would finish before the second starts, so a failing
// item would use two of its three attempts within a minute.
const MIN_GAP_MS = 10 * 60_000;
api.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_PERIODIC && alarm.name !== ALARM_SOON) return;
  const { lastRun } = await local.get('lastRun');
  const sinceLast = Date.now() - (lastRun?.at || 0);
  if (sinceLast >= 0 && sinceLast < MIN_GAP_MS) return;
  runAll(alarm.name);
});

/* ----------------------------------------------------------- permissions */

async function hasAccess(store) {
  const origins = originsFor(store);
  if (!origins.length) return true;
  try {
    return await api.permissions.contains({ origins });
  } catch {
    return false;
  }
}

/* ----------------------------------------------------------- keep-alive */
// Chrome stops an idle service worker after ~30 s; an extension API call resets that timer.
let keepAliveTimer = null;
function keepAlive(on) {
  clearInterval(keepAliveTimer);
  keepAliveTimer = on ? setInterval(() => api.runtime.getPlatformInfo(), 20_000) : null;
}

async function sleepAwake(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, Math.min(15_000, end - Date.now())));
    await api.runtime.getPlatformInfo();
  }
}

/* ------------------------------------------------------------ claim tabs */
// Store scripts are injected only into tabs this extension opened for a task,
// so nothing runs while you browse the stores yourself.

const pending = new Map(); // taskId -> { resolve, deadline, tabId, task, attention }
const tabTasks = new Map(); // tabId -> task
let claimWindowId = null;

async function rememberTask(tabId, task) {
  tabTasks.set(tabId, task);
  if (session) await session.set({ [`task:${tabId}`]: task });
}

async function forgetTask(tabId) {
  tabTasks.delete(tabId);
  if (session) await session.remove(`task:${tabId}`);
}

async function lookupTask(tabId) {
  if (tabTasks.has(tabId)) return tabTasks.get(tabId);
  if (!session) return null;
  const key = `task:${tabId}`;
  return (await session.get(key))[key] || null;
}

async function inject(tabId, task) {
  const script = STORES[task.store]?.script;
  if (!script) return;
  try {
    await api.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ['content/common.js', `content/${script}.js`],
    });
  } catch {
    // Still on about:blank, an error page, or a frame on a host we can't access.
  }
}

api.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status !== 'complete') return;
  lookupTask(tabId).then((task) => task && inject(tabId, task));
});

async function openTaskTab(settings) {
  if (settings.tabMode === 'window' && api.windows) {
    if (claimWindowId !== null) {
      try {
        await api.windows.get(claimWindowId);
        return await api.tabs.create({ windowId: claimWindowId, url: 'about:blank', active: false });
      } catch {
        claimWindowId = null;
      }
    }
    try {
      // Firefox doesn't support `focused: false` (it logs "Opening inactive windows is not
      // supported" and ignores it); a minimized window isn't focused there anyway.
      const win = await api.windows.create({
        url: 'about:blank',
        state: 'minimized',
        ...(IS_FIREFOX ? {} : { focused: false }),
      });
      claimWindowId = win.id;
      return win.tabs?.[0] ?? (await api.tabs.query({ windowId: win.id }))[0];
    } catch {}
  }
  return api.tabs.create({ url: 'about:blank', active: false });
}

/** Brings a tab to the front. Only a minimized window is restored: 'normal' would also
 *  un-maximize the user's own window or take it out of fullscreen. */
async function focusTab(tabId, extra = {}) {
  const tab = await api.tabs.update(tabId, { active: true, ...extra });
  if (!api.windows) return tab;
  const win = await api.windows.get(tab.windowId);
  await api.windows.update(tab.windowId, win.state === 'minimized' ? { focused: true, state: 'normal' } : { focused: true });
  return tab;
}

async function closeClaimWindow() {
  if (claimWindowId === null) return;
  try {
    await api.windows.remove(claimWindowId);
  } catch {}
  claimWindowId = null;
}

/** Opens task.url in a background tab and waits for the page script's result. */
async function runTask(task, { timeout = 120_000 } = {}) {
  // Only the store's own https pages are ever opened and scripted, whatever a feed or page said.
  if (!isStoreUrl(task.url, task.store)) {
    return { status: 'error', message: `Refused to open a page outside ${STORES[task.store]?.name || 'the store'}` };
  }
  const { settings } = await getAll();
  const tab = await openTaskTab(settings);
  const fullTask = { ...task, id: crypto.randomUUID(), tabId: tab.id };
  await rememberTask(tab.id, fullTask);

  // Frames such as Epic's checkout appear after the page has loaded, so inject
  // again now and then; the page script ignores a repeat in the same document.
  const reinject = setInterval(() => inject(tab.id, fullTask), 4000);

  const result = await new Promise((resolve) => {
    pending.set(fullTask.id, { resolve, deadline: Date.now() + timeout, tabId: tab.id, task: fullTask, attention: false });
    api.tabs.update(tab.id, { url: task.url, muted: true }).catch((e) => resolve({ status: 'error', message: e.message }));
  });

  clearInterval(reinject);
  pending.delete(fullTask.id);
  await forgetTask(tab.id);
  if (result.keepOpen) {
    // e.g. Prime's account linking: only the user can finish it.
    try {
      const t = await focusTab(tab.id, { muted: false });
      // The user needs this tab after the run: the claim window now belongs to them,
      // so the end of the run must not close it (later tasks open a new one).
      if (t.windowId === claimWindowId) claimWindowId = null;
    } catch {}
  } else {
    try {
      await api.tabs.remove(tab.id);
    } catch {}
  }
  return result;
}

setInterval(() => {
  const now = Date.now();
  for (const [, p] of pending) {
    if (now > p.deadline) {
      p.resolve({
        status: p.attention ? 'needsAttention' : 'timeout',
        message: p.attention ? 'The security check was not completed in time' : 'Timed out',
      });
    }
  }
}, 2000);

api.tabs.onRemoved.addListener((tabId) => {
  for (const [, p] of pending) if (p.tabId === tabId) p.resolve({ status: 'cancelled', message: 'Tab was closed' });
});

/* -------------------------------------------------------------- messages */

// Messages come from two places only: the popup (an extension page) and the page
// scripts this extension injected into its own claim tabs. Other extensions and
// web pages can't reach onMessage at all; the checks below also keep a page script
// from using popup commands, or from speaking for a different tab or store.
const EXTENSION_ORIGIN = api.runtime.getURL('');

const fromPopup = (sender) =>
  sender?.id === api.runtime.id && typeof sender.url === 'string' && sender.url.startsWith(EXTENSION_ORIGIN);

async function taskForSender(sender) {
  if (sender?.id !== api.runtime.id || !sender.tab || typeof sender.url !== 'string') return null;
  const task = await lookupTask(sender.tab.id);
  // The frame must be on the task's own store (not, say, an embedded third-party frame).
  return task && isStoreUrl(sender.url, task.store) ? task : null;
}

function pendingForSender(msg, sender) {
  const p = typeof msg?.taskId === 'string' ? pending.get(msg.taskId) : null;
  return p && sender?.tab && p.tabId === sender.tab.id && isStoreUrl(sender.url, p.task.store) ? p : null;
}

const clip = (v, n = 300) => String(v ?? '').slice(0, n);

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handleMessage(msg, sender).then(sendResponse).catch((e) => sendResponse({ error: e.message }));
  return true;
});

async function handleMessage(msg, sender) {
  if (!msg || typeof msg.type !== 'string') return null;
  if (fromPopup(sender)) return handlePopupMessage(msg);

  switch (msg.type) {
    // ---- from page scripts in claim tabs
    case 'fgc:hello': {
      const task = await taskForSender(sender);
      if (!task) return null;
      // Only what the page script needs: no settings, other games, codes or history.
      return { id: task.id, store: task.store, mode: task.mode, item: task.item || null, data: task.data || null };
    }
    case 'fgc:heartbeat': {
      const p = pendingForSender(msg, sender);
      // After a security check, keep a short grace period so a check solved near the
      // end of its 10 minutes can still finish the claim (capped at 15 minutes).
      if (p?.attention) p.deadline = Math.max(p.deadline, Math.min(Date.now() + 90_000, p.attentionAt + 15 * 60_000));
      return { ok: !!p };
    }
    case 'fgc:log': {
      const p = pendingForSender(msg, sender);
      if (p) await log(`[${p.task.store}] ${clip(msg.msg)}`);
      return { ok: !!p };
    }
    case 'fgc:attention': {
      const p = pendingForSender(msg, sender);
      if (!p) return { ok: false };
      const reason = msg.reason === 'captcha' ? 'captcha' : clip(msg.reason, 160);
      p.deadline = Math.max(p.deadline, Date.now() + 10 * 60_000);
      if (!p.attention) {
        p.attention = true;
        p.attentionAt = Date.now();
        await log(`[${p.task.store}] needs you: ${reason}`);
        try {
          await focusTab(p.tabId, { muted: false });
        } catch {}
        notify(
          `fgc-attn-${p.tabId}`,
          `${STORES[p.task.store].name} needs you`,
          reason === 'captcha'
            ? 'Please complete the security check in the opened tab. The claim continues after that.'
            : reason
        );
      }
      return { ok: true };
    }
    case 'fgc:result': {
      const p = pendingForSender(msg, sender);
      if (p) p.resolve(cleanResult(msg.result, p.task.store));
      return { ok: !!p };
    }
    default:
      return null;
  }
}

async function handlePopupMessage(msg) {
  switch (msg.type) {
    case 'fgc:runNow':
      runAll('manual', { force: true });
      return { ok: true };
    case 'fgc:claim':
      if (typeof msg.key === 'string') claimOne(msg.key);
      return { ok: true };
    case 'fgc:loggedIn': {
      // "I've logged in, continue": re-check one store now, or at the end of the running check.
      const store = typeof msg.store === 'string' && Object.hasOwn(STORES, msg.store) ? msg.store : null;
      if (!store || STORES[store].notifyOnly) return { ok: false };
      if (busy) {
        recheckAfterLogin.add(store);
        return { ok: true, queued: true };
      }
      runAll('manual', { force: true, only: [store] });
      return { ok: true, queued: false };
    }
    case 'fgc:redeemCode':
      if (typeof msg.code === 'string') redeemCode(msg.code);
      return { ok: true };
    case 'fgc:saveSettings': {
      const settings = mergeSettings(msg.settings);
      await patch({ settings });
      await setupAlarm(settings, { reset: !!msg.intervalChanged });
      updateBadge();
      return { ok: true };
    }
    case 'fgc:resetHistory':
      await patch({ claimed: {}, attempts: {}, storeStatus: {}, log: [], seen: {} });
      updateBadge();
      return { ok: true };
    case 'fgc:refreshBadge':
      updateBadge();
      return { ok: true };
    default:
      return null;
  }
}

const RESULT_STATUSES = new Set([
  'ok', 'claimed', 'owned', 'notLoggedIn', 'noPrime', 'linkRequired', 'unavailable', 'external', 'notFree',
  'needsAttention', 'timeout', 'cancelled', 'error',
]);

/** A page script's result, reduced to known fields and plain values. */
function cleanResult(r, store) {
  if (!r || typeof r !== 'object') return { status: 'error', message: 'Empty result' };
  const out = {
    status: RESULT_STATUSES.has(r.status) ? r.status : 'error',
    message: clip(r.message),
    keepOpen: r.keepOpen === true,
  };
  if (typeof r.title === 'string' && r.title.trim()) out.title = clip(r.title, 200);
  if (typeof r.code === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(r.code)) out.code = r.code;
  if (typeof r.redeemUrl === 'string') out.redeemUrl = r.redeemUrl;
  if (Array.isArray(r.items)) {
    out.items = r.items.slice(0, 200).filter((i) => i && typeof i === 'object' && typeof i.title === 'string').map((i) => ({
      id: typeof i.id === 'string' ? clip(i.id, 120) : undefined,
      title: clip(i.title, 200),
      // Links to anywhere but the store itself are dropped: they'd be opened and scripted.
      url: isStoreUrl(i.url, store) ? i.url : undefined,
      image: safeImage(i.image),
      description: clip(i.description, 300),
      endDate: typeof i.endDate === 'string' ? clip(i.endDate, 40) : null,
      status: ['available', 'owned', 'upcoming'].includes(i.status) ? i.status : undefined,
      claimed: i.claimed === true,
      note: clip(i.note, 120),
      mode: ['internal', 'external', 'giveaway', 'product'].includes(i.mode) ? i.mode : undefined,
      destination: PRIME_DESTINATIONS[i.destination] ? i.destination : undefined,
      productId: typeof i.productId === 'string' ? clip(i.productId, 80) : undefined,
    }));
  }
  return out;
}

/* ------------------------------------------------------------ the runner */

let busy = false;
let runStartedAt = 0;
const setRunning = (message) => patch({ running: { startedAt: runStartedAt, message } });

async function withBusy(fn) {
  await booted;
  if (busy) return false;
  busy = true;
  runStartedAt = Date.now();
  keepAlive(true);
  try {
    await fn();
  } catch (e) {
    await log(`Run failed: ${e.message}`, 'error');
  } finally {
    await patch({ running: null });
    await closeClaimWindow();
    keepAlive(false);
    busy = false;
    updateBadge();
  }
  return true;
}

// Stores the user said they have just logged in to, while a run was busy: re-checked
// at the end of that run (see the "I've logged in, continue" banner button).
const recheckAfterLogin = new Set();

function runAll(trigger, { force = false, only = null } = {}) {
  return withBusy(async () => {
    const { settings } = await getAll();
    const ctx = { force, claimed: [], newItems: [], lastEpicClaimAt: 0, lastFabClaimAt: 0 };
    await setRunning('Checking stores…');
    await log(only ? `Checking ${only.map((s) => STORES[s].name).join(', ')} again (you logged in)` : `Check started (${trigger === 'manual' ? 'manual' : 'scheduled'})`);

    const checkStore = async (store) => {
      if (!settings.stores[store]) return;
      if (!(await hasAccess(store))) {
        await updateStoreStatus(store, 'noAccess', 'Site access not granted');
        return;
      }
      try {
        await processStore(store, settings, ctx);
      } catch (e) {
        await updateStoreStatus(store, 'error', e.message);
        await log(`[${store}] ${e.message}`, 'error');
      }
    };
    for (const store of only || STORE_ORDER) {
      recheckAfterLogin.delete(store); // checked now; no need to repeat it at the end
      await checkStore(store);
    }
    // Logged in while this run was going: check those stores again, past the login pause.
    while (recheckAfterLogin.size) {
      const [store] = recheckAfterLogin;
      recheckAfterLogin.delete(store);
      await log(`[${store}] checking again (you logged in)`);
      const forced = ctx.force;
      ctx.force = true;
      await checkStore(store);
      ctx.force = forced;
    }

    await patch({ lastRun: { at: Date.now(), trigger, claimed: ctx.claimed.length } });
    await log(`Check finished: ${ctx.claimed.length} new game(s) claimed`);

    if (ctx.claimed.length && settings.notifyClaimed) {
      notify(
        'fgc-claimed',
        `Claimed ${ctx.claimed.length} free game${ctx.claimed.length > 1 ? 's' : ''}`,
        ctx.claimed.map((i) => `${i.title} (${STORES[i.store].short})`).join('\n')
      );
    }
    if (ctx.newItems.length && settings.notifyNew) {
      notify(
        'fgc-new',
        `${ctx.newItems.length} new free game${ctx.newItems.length > 1 ? 's' : ''}`,
        ctx.newItems.slice(0, 6).map((i) => `${i.title} (${STORES[i.store].short})`).join('\n')
      );
    }
  });
}

function canTryAgain(attempt) {
  if (!attempt) return true;
  if (['unavailable', 'external', 'notFree', 'linkRequired'].includes(attempt.status)) return false;
  if (attempt.count < MAX_ATTEMPTS) return true;
  return Date.now() - attempt.at > RETRY_AFTER_MS; // a fresh round once a day
}

async function processStore(store, settings, ctx) {
  const state = await getAll();
  const st = state.storeStatus[store];
  const loginBackoff = !ctx.force && st?.status === 'notLoggedIn' && Date.now() - st.at < LOGIN_BACKOFF_MS;

  await setRunning(`Checking ${STORES[store].name}…`);
  const res = await discover[store](settings);
  let items = res.items || [];
  for (const err of res.errors || []) await log(`[${store}] ${err}`, 'error');

  let stop = false;
  let scanError = '';
  const previousScanned = (state.games[store] || []).filter((i) => i.scanned);
  if (res.scan && !loginBackoff) {
    const r = await runTask({ store, mode: 'scan', url: res.scan.url }, { timeout: 90_000 });
    const scanned = normalizeScanned(store, r.items || []);
    if (r.status === 'ok') {
      items = items.concat(scanned);
    } else if (r.status === 'notLoggedIn') {
      stop = true;
      await markLoggedOut(store, r.message);
      items = items.concat(scanned.length ? scanned : previousScanned);
    } else if (r.status === 'noPrime') {
      stop = true;
      await updateStoreStatus(store, 'noPrime', 'This Amazon account has no Prime membership');
      await log(`[${store}] this Amazon account has no Prime membership`, 'error');
    } else {
      scanError = r.message || r.status;
      await log(`[${store}] scan: ${scanError}`, 'error');
      items = items.concat(previousScanned);
    }
  } else if (res.scan) {
    items = items.concat(previousScanned);
  }

  // When each item was first seen, for "New" tags and notifications.
  const { seen = {} } = await local.get('seen');
  const firstRun = Object.keys(seen).length === 0;
  for (const item of items) {
    if (!seen[item.key]) {
      seen[item.key] = Date.now();
      if (!firstRun && ['available', 'manual', 'upcoming'].includes(item.status) && !state.claimed[item.key]) {
        ctx.newItems.push(item);
      }
    }
    item.firstSeen = seen[item.key];
  }
  // Forget this store's keys that left its list long ago, so `seen` doesn't grow forever.
  const current = new Set(items.map((i) => i.key));
  for (const [key, at] of Object.entries(seen)) {
    if (key.startsWith(`${store}:`) && !current.has(key) && Date.now() - at > SEEN_KEEP_MS) delete seen[key];
  }
  await patch({ seen });

  // Links and images from feeds and pages: https only, nothing else is kept.
  for (const item of items) {
    item.url = safeLink(item.url);
    item.image = safeImage(item.image);
  }
  const { games = {} } = await local.get('games');
  games[store] = dedupe(items.filter((i) => i.url));
  await patch({ games });

  if (stop) return;
  if (loginBackoff) {
    await log(`[${store}] not claiming: waiting for you to log in`);
    return;
  }
  // A failed page scan shows as an error in the popup, not as a healthy store.
  await updateStoreStatus(store, scanError ? 'error' : 'ok', scanError ? `Page scan failed: ${scanError}` : '');
  if (STORES[store].notifyOnly) return;
  // "Only list games": nothing is claimed by a check, scheduled or manual; the
  // Claim button on a game (claimOne) is the only way to claim then.
  if (!settings.autoClaim) return;

  for (const item of games[store]) {
    const fresh = await getAll();
    if (item.status !== 'available' || fresh.claimed[item.key] || fresh.ignored[item.key]) continue;
    if (!canTryAgain(fresh.attempts[item.key])) continue;
    if (store === 'prime' && !fresh.settings.primeDestinations?.[item.destination || 'aga']) continue;

    if (store === 'epic' && settings.epicPace && ctx.lastEpicClaimAt) {
      const [min, max] = EPIC_PAUSE_MS;
      const wait = min + Math.floor(Math.random() * (max - min));
      await setRunning(`Waiting ${Math.round(wait / 1000)} s before the next Epic claim…`);
      await sleepAwake(wait);
    }
    if (store === 'fab' && ctx.lastFabClaimAt) {
      const [min, max] = FAB_PAUSE_MS;
      const wait = min + Math.floor(Math.random() * (max - min));
      await setRunning(`Waiting ${Math.round(wait / 1000)} s before the next Fab claim…`);
      await sleepAwake(wait);
    }
    const r = await claimItem(item);
    if (store === 'epic') ctx.lastEpicClaimAt = Date.now();
    // Only after a real checkout: owned assets are just a page visit.
    if (store === 'fab' && r.status === 'claimed') ctx.lastFabClaimAt = Date.now();
    if (r.status === 'claimed') ctx.claimed.push(item);
    if (r.status === 'notLoggedIn') break;
  }
}

const SEEN_KEEP_MS = 90 * 24 * 60 * 60 * 1000;

function normalizeScanned(store, list) {
  return (list || [])
    .filter((i) => i && i.title && i.url)
    .map((i) => ({
      key: `${store}:${i.id || slugify(i.title)}`,
      store,
      id: i.id || slugify(i.title),
      title: i.title,
      url: i.url,
      image: i.image || '',
      description: i.description || '',
      endDate: i.endDate || null,
      status: i.claimed ? 'owned' : i.status || 'available',
      note: i.note || '',
      mode: i.mode,
      destination: i.destination,
      productId: i.productId,
      scanned: true,
    }));
}

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

function dedupe(items) {
  const seen = new Map();
  for (const i of items) if (!seen.has(i.key)) seen.set(i.key, i);
  return [...seen.values()];
}

async function markLoggedOut(store, why = '') {
  // `why`: the page script's own reason (which signal said "logged out"), for the log.
  const detail = why && !/^not (logged|signed) in( to [\w .]+)?$/i.test(why) ? `: ${why}` : '';
  await updateStoreStatus(store, 'notLoggedIn', `Not logged in${detail}`);
  await log(`[${store}] not logged in${detail}`, 'error');
  notify(
    `fgc-login-${store}`,
    `Log in to ${STORES[store].name}`,
    `Free Game Claimer uses your existing ${STORES[store].name} login. Click to sign in.`
  );
}

async function addCode(entry) {
  const { codes = [] } = await local.get('codes');
  if (codes.some((c) => c.code === entry.code)) return;
  codes.unshift({ ...entry, at: Date.now(), redeemed: false });
  await patch({ codes: codes.slice(0, 200) });
}

async function claimItem(item) {
  await setRunning(`Claiming ${item.title}…`);
  await log(`[${item.store}] claiming "${item.title}"`);
  // The page script never sees the settings; Fab only gets the one choice it acts on.
  const data = item.store === 'fab' ? { acceptEula: (await getAll()).settings.fabAcceptEula === true } : undefined;
  const r = await runTask(
    { store: item.store, mode: 'claim', url: item.url, item, data },
    { timeout: item.store === 'epic' ? 240_000 : 150_000 }
  );
  const { claimed, attempts, settings } = await getAll();

  if (r.code) {
    const dest = PRIME_DESTINATIONS[item.destination] || 'another store';
    await addCode({
      key: item.key,
      title: r.title || item.title,
      code: r.code,
      destination: item.destination || '',
      destinationName: dest,
      url: safeRedeemUrl(r.redeemUrl, item.destination),
    });
    await log(`[${item.store}] code for "${item.title}" saved (redeem on ${dest})`);
    if (item.destination === 'gog' && settings.primeRedeemGog && (await hasAccess('gog'))) {
      await redeemOnGog(r.code, r.title || item.title);
    } else if (settings.notifyClaimed) {
      notify(`fgc-code-${item.key}`, 'Code ready to redeem', `${item.title}: redeem it on ${dest}. The code is in the popup.`);
    }
  }

  switch (r.status) {
    case 'claimed':
    case 'owned':
      claimed[item.key] = {
        key: item.key,
        store: item.store,
        title: r.title || item.title,
        url: item.url,
        image: item.image,
        how: r.status,
        note: r.message || '',
        at: Date.now(),
      };
      delete attempts[item.key];
      await log(`[${item.store}] ${r.status === 'claimed' ? 'claimed' : 'already in library'}: "${item.title}"`);
      if (r.status === 'claimed' && item.store === 'gog' && settings.gogUnsubscribe) await gogUnsubscribe();
      break;
    case 'notLoggedIn':
      await markLoggedOut(item.store, r.message);
      break;
    case 'cancelled':
      // You closed the claim tab: your choice, not a failure, so no attempt is used up.
      await log(`[${item.store}] "${item.title}": you closed the tab (not counted as a failed attempt)`);
      break;
    case 'linkRequired':
      attempts[item.key] = { count: MAX_ATTEMPTS, at: Date.now(), status: 'linkRequired', message: r.message || 'Link your account' };
      notify(`fgc-link-${item.key}`, 'Account linking needed', `${item.title}: ${r.message || 'finish linking your account in the opened tab.'}`);
      break;
    case 'unavailable':
    case 'external':
    case 'notFree':
      attempts[item.key] = { count: MAX_ATTEMPTS, at: Date.now(), status: r.status, message: r.message || '' };
      await log(`[${item.store}] "${item.title}": ${r.message || r.status}`);
      break;
    default: {
      const prev = attempts[item.key];
      const count = prev && Date.now() - prev.at > RETRY_AFTER_MS ? 1 : (prev?.count || 0) + 1;
      attempts[item.key] = { count, at: Date.now(), status: r.status, message: r.message || '' };
      await log(`[${item.store}] failed "${item.title}": ${r.message || r.status}`, 'error');
    }
  }
  await patch({ claimed, attempts });
  return r;
}

function claimOne(key) {
  return withBusy(async () => {
    const { games, attempts } = await getAll();
    const item = Object.values(games).flat().find((i) => i.key === key);
    if (!item || STORES[item.store]?.notifyOnly || !(await hasAccess(item.store))) return;
    delete attempts[key];
    await patch({ attempts });
    const r = await claimItem(item);
    if (r.status === 'claimed') notify('fgc-claimed', 'Game claimed', `${item.title} (${STORES[item.store].short})`);
  });
}

/* ----------------------------------------------------------- GOG extras */

async function redeemOnGog(code, title) {
  await setRunning(`Redeeming the GOG code for ${title}…`);
  const r = await runTask(
    { store: 'gog', mode: 'redeem', url: 'https://www.gog.com/en/redeem', data: { code, title } },
    { timeout: 90_000 }
  );
  const { codes = [] } = await local.get('codes');
  const entry = codes.find((c) => c.code === code);
  if (r.status === 'claimed' || r.status === 'owned') {
    if (entry) entry.redeemed = true;
    await log(`[gog] redeemed the code for "${title}"`);
  } else {
    await log(`[gog] could not redeem the code for "${title}": ${r.message || r.status}`, 'error');
    notify(`fgc-code-${code}`, 'Code ready to redeem', `${title}: redeem it on GOG. The code is in the popup.`);
  }
  await patch({ codes });
}

function redeemCode(code) {
  return withBusy(async () => {
    const { codes = [] } = await local.get('codes');
    const entry = codes.find((c) => c.code === code);
    if (entry?.destination === 'gog' && (await hasAccess('gog'))) await redeemOnGog(code, entry.title);
  });
}

async function gogUnsubscribe() {
  const r = await runTask(
    { store: 'gog', mode: 'unsubscribe', url: 'https://www.gog.com/en/account/settings/subscriptions' },
    { timeout: 60_000 }
  );
  await log(
    r.status === 'ok'
      ? '[gog] turned off GOG marketing emails'
      : `[gog] couldn't turn off marketing emails: ${r.message || r.status}`
  );
}

/* ---------------------------------------------------- badge & notices */

async function updateBadge() {
  try {
    const { settings, games, claimed, attempts, storeStatus, ignored, codes } = await getAll();
    const enabled = STORE_ORDER.filter((s) => settings.stores[s]);
    let needsUser = false;
    for (const s of enabled) {
      // Site access is checked live: a stored 'noAccess' stays until the next run,
      // even after the user clicked Allow.
      if (!(await hasAccess(s)) || storeStatus[s]?.status === 'notLoggedIn') needsUser = true;
    }
    const waiting = enabled
      .filter((s) => !STORES[s].notifyOnly)
      .flatMap((s) => games[s] || [])
      .filter((i) => i.status === 'available' && !claimed[i.key] && !ignored[i.key] && canTryAgain(attempts[i.key]))
      // Same rule as the claim loop: Prime offers for a destination that's switched off are never claimed.
      .filter((i) => i.store !== 'prime' || settings.primeDestinations[i.destination || 'aga'])
      .length;
    const openCodes = codes.filter((c) => !c.redeemed).length;

    let text = '';
    let color = '#3ddc84';
    if (needsUser) {
      text = '!';
      color = '#f5a524';
    } else if (waiting) {
      text = String(waiting);
      color = '#5aa9ff';
    } else if (openCodes) {
      text = String(openCodes);
      color = '#f5a524';
    }
    await api.action.setBadgeText({ text });
    await api.action.setBadgeBackgroundColor({ color });
  } catch {}
}

async function notify(id, title, message) {
  try {
    await api.notifications.create(id, {
      type: 'basic',
      iconUrl: api.runtime.getURL('icons/icon-128.png'),
      title,
      message,
    });
  } catch {}
}

api.notifications?.onClicked.addListener(async (id) => {
  if (id.startsWith('fgc-login-')) {
    const store = id.slice('fgc-login-'.length);
    if (STORES[store]) await api.tabs.create({ url: STORES[store].loginUrl });
  } else if (id.startsWith('fgc-attn-')) {
    try {
      await focusTab(Number(id.slice('fgc-attn-'.length)));
    } catch {}
  }
  api.notifications.clear(id);
});

/* ---------------------------------------------------------- worker boot */
// A restarted worker has lost any run in progress: clean up after it.
const booted = (async () => {
  await patch({ running: null });
  if (session) {
    const all = await session.get(null);
    for (const key of Object.keys(all)) {
      if (!key.startsWith('task:')) continue;
      try {
        await api.tabs.remove(Number(key.slice(5)));
      } catch {}
      await session.remove(key);
    }
  }
  updateBadge();
})().catch(() => {});
