// Free Game Claimer — background script (service worker in Chrome, event page in Firefox).
import {
  STORES,
  STORE_ORDER,
  INTERVALS,
  DEFAULT_SETTINGS,
  MAX_ATTEMPTS,
  LOGIN_BACKOFF_MS,
} from './shared/constants.js';
import { discover } from './stores.js';

const api = globalThis.browser ?? globalThis.chrome;
const ALARM_PERIODIC = 'fgc-check';
const ALARM_SOON = 'fgc-soon';

/* --------------------------------------------------------------- storage */

const local = api.storage.local;
const session = api.storage.session ?? null;

async function getAll() {
  const s = await local.get(null);
  return {
    settings: mergeSettings(s.settings),
    games: s.games || {},
    claimed: s.claimed || {},
    attempts: s.attempts || {},
    storeStatus: s.storeStatus || {},
    lastRun: s.lastRun || null,
    running: s.running || null,
    log: s.log || [],
  };
}

function mergeSettings(saved = {}) {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    stores: { ...DEFAULT_SETTINGS.stores, ...(saved.stores || {}) },
  };
}

const patch = (obj) => local.set(obj);

async function log(msg, level = 'info') {
  console[level === 'error' ? 'error' : 'log']('[FGC]', msg);
  const { log: entries = [] } = await local.get('log');
  entries.push({ at: Date.now(), level, msg });
  await local.set({ log: entries.slice(-200) });
}

async function updateStoreStatus(store, status, message = '') {
  const { storeStatus = {} } = await local.get('storeStatus');
  storeStatus[store] = { status, message, at: Date.now() };
  await local.set({ storeStatus });
}

/* -------------------------------------------------------------- schedule */

async function setupAlarm(settings, { reset = false } = {}) {
  const minutes = INTERVALS[settings.interval]?.minutes || 0;
  const existing = await api.alarms.get(ALARM_PERIODIC);
  if (!minutes) {
    if (existing) await api.alarms.clear(ALARM_PERIODIC);
    return;
  }
  if (existing && existing.periodInMinutes === minutes && !reset) return;
  await api.alarms.create(ALARM_PERIODIC, { delayInMinutes: minutes, periodInMinutes: minutes });
}

function runSoon(delayMinutes = 1) {
  return api.alarms.create(ALARM_SOON, { delayInMinutes: delayMinutes });
}

api.runtime.onInstalled.addListener(async ({ reason }) => {
  const { settings } = await getAll();
  await patch({ settings });
  await setupAlarm(settings, { reset: true });
  if (reason === 'install') await runSoon(1);
  updateBadge();
});

api.runtime.onStartup.addListener(async () => {
  const { settings } = await getAll();
  await setupAlarm(settings);
  if (settings.runOnStartup || settings.interval === 'startup') await runSoon(1);
});

api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_PERIODIC || alarm.name === ALARM_SOON) runAll(alarm.name);
});

/* ----------------------------------------------------------- permissions */

function hostOrigins() {
  return api.runtime.getManifest().host_permissions || [];
}

async function hasHostPermissions() {
  try {
    return await api.permissions.contains({ origins: hostOrigins() });
  } catch {
    return false;
  }
}

/* ----------------------------------------------------------- keep-alive */
// Chrome stops idle service workers after ~30 s. Calling an extension API
// periodically while a run is in progress keeps the worker alive.

let keepAliveTimer = null;
function keepAlive(on) {
  clearInterval(keepAliveTimer);
  keepAliveTimer = on ? setInterval(() => api.runtime.getPlatformInfo(), 20_000) : null;
}

/* ------------------------------------------------------------ claim tabs */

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

async function openTaskTab(settings) {
  if (settings.tabMode === 'window') {
    if (claimWindowId !== null) {
      try {
        await api.windows.get(claimWindowId);
        return await api.tabs.create({ windowId: claimWindowId, url: 'about:blank', active: false });
      } catch {
        claimWindowId = null;
      }
    }
    const win = await api.windows.create({ url: 'about:blank', focused: false, state: 'minimized' });
    claimWindowId = win.id;
    return win.tabs?.[0] ?? (await api.tabs.query({ windowId: win.id }))[0];
  }
  return api.tabs.create({ url: 'about:blank', active: false });
}

async function closeClaimWindow() {
  if (claimWindowId === null) return;
  try {
    await api.windows.remove(claimWindowId);
  } catch {}
  claimWindowId = null;
}

/**
 * Opens `task.url` in a background tab and waits for the content script to
 * report a result. Content scripts only act in tabs registered here.
 */
async function runTask(task, { timeout = 120_000 } = {}) {
  const { settings } = await getAll();
  const tab = await openTaskTab(settings);
  const fullTask = { ...task, id: crypto.randomUUID(), tabId: tab.id };
  await rememberTask(tab.id, fullTask);

  const result = await new Promise((resolve) => {
    pending.set(fullTask.id, {
      resolve,
      deadline: Date.now() + timeout,
      tabId: tab.id,
      task: fullTask,
      attention: false,
    });
    api.tabs.update(tab.id, { url: task.url, muted: true }).catch((e) =>
      resolve({ status: 'error', message: e.message })
    );
  });

  pending.delete(fullTask.id);
  await forgetTask(tab.id);
  try {
    await api.tabs.remove(tab.id);
  } catch {}
  return result;
}

// Watchdog for task timeouts.
setInterval(() => {
  const now = Date.now();
  for (const [, p] of pending) {
    if (now > p.deadline) {
      p.resolve({
        status: p.attention ? 'needsAttention' : 'timeout',
        message: p.attention ? 'Security check was not completed in time' : 'Timed out',
      });
    }
  }
}, 2000);

api.tabs.onRemoved.addListener((tabId) => {
  for (const [, p] of pending) {
    if (p.tabId === tabId) p.resolve({ status: 'cancelled', message: 'Tab was closed' });
  }
});

/* -------------------------------------------------------------- messages */

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handleMessage(msg, sender)
    .then(sendResponse)
    .catch((e) => sendResponse({ error: e.message }));
  return true;
});

async function handleMessage(msg, sender) {
  const findPending = () => pending.get(msg.taskId);

  switch (msg?.type) {
    // ---- from content scripts
    case 'fgc:hello': {
      if (!sender.tab) return null;
      const task = await lookupTask(sender.tab.id);
      return task ? { id: task.id, store: task.store, mode: task.mode, item: task.item || null } : null;
    }
    case 'fgc:heartbeat':
      return { ok: true };
    case 'fgc:log':
      await log(`[${msg.store}] ${msg.msg}`);
      return { ok: true };
    case 'fgc:attention': {
      const p = findPending();
      if (!p) return { ok: false };
      p.deadline = Math.max(p.deadline, Date.now() + 5 * 60_000);
      if (!p.attention) {
        p.attention = true;
        await log(`[${p.task.store}] needs your attention: ${msg.reason}`);
        try {
          const tab = await api.tabs.update(p.tabId, { active: true });
          await api.windows.update(tab.windowId, { focused: true, state: 'normal' });
        } catch {}
        notify(`fgc-attn-${p.tabId}`, `${STORES[p.task.store].name} needs you`, msg.reason === 'captcha'
          ? 'Please complete the security check in the opened tab so the game can be claimed.'
          : msg.reason);
      }
      return { ok: true };
    }
    case 'fgc:result': {
      const p = findPending();
      if (p) p.resolve(msg.result || { status: 'error', message: 'Empty result' });
      return { ok: true };
    }

    // ---- from the popup
    case 'fgc:runNow':
      runAll('manual', { force: true });
      return { ok: true };
    case 'fgc:claim':
      claimOne(msg.key);
      return { ok: true };
    case 'fgc:saveSettings': {
      const settings = mergeSettings(msg.settings);
      await patch({ settings });
      await setupAlarm(settings, { reset: !!msg.intervalChanged });
      updateBadge();
      return { ok: true };
    }
    case 'fgc:resetHistory':
      await patch({ claimed: {}, attempts: {}, storeStatus: {}, log: [] });
      updateBadge();
      return { ok: true };
    case 'fgc:permissionsChanged':
      updateBadge();
      return { ok: true };
    default:
      return null;
  }
}

/* ------------------------------------------------------------ the runner */

let busy = false;

async function setRunning(message) {
  await patch({ running: { startedAt: runStartedAt, message } });
}
let runStartedAt = 0;

async function runAll(trigger, { force = false } = {}) {
  await booted;
  if (busy) return;
  busy = true;
  runStartedAt = Date.now();
  keepAlive(true);
  const newlyClaimed = [];

  try {
    const { settings } = await getAll();
    if (!(await hasHostPermissions())) {
      await log('Site access has not been granted yet. Open the popup and click "Grant access".', 'error');
      return;
    }
    await setRunning('Checking stores…');
    await log(`Check started (${trigger === 'manual' ? 'manual' : 'scheduled'})`);

    for (const store of STORE_ORDER) {
      if (!settings.stores[store]) continue;
      try {
        await processStore(store, settings, { force, newlyClaimed });
      } catch (e) {
        await updateStoreStatus(store, 'error', e.message);
        await log(`[${store}] ${e.message}`, 'error');
      }
    }

    await patch({ lastRun: { at: Date.now(), trigger, claimed: newlyClaimed.length } });
    await log(`Check finished — ${newlyClaimed.length} new game(s) claimed`);

    if (newlyClaimed.length) {
      notify(
        'fgc-claimed',
        `Claimed ${newlyClaimed.length} free game${newlyClaimed.length > 1 ? 's' : ''}`,
        newlyClaimed.map((i) => `${i.title} (${STORES[i.store].short})`).join('\n')
      );
    }
  } catch (e) {
    await log(`Run failed: ${e.message}`, 'error');
  } finally {
    await patch({ running: null });
    await closeClaimWindow();
    keepAlive(false);
    busy = false;
    updateBadge();
  }
}

async function processStore(store, settings, { force, newlyClaimed }) {
  const state = await getAll();
  const st = state.storeStatus[store];
  const loginBackoff =
    !force && st?.status === 'notLoggedIn' && Date.now() - st.at < LOGIN_BACKOFF_MS;

  await setRunning(`Checking ${STORES[store].name}…`);
  const res = await discover[store](settings);
  let items = res.items || [];
  for (const err of res.errors || []) await log(`[${store}] ${err}`, 'error');

  let loggedOutNow = false;
  if (res.scan && !loginBackoff) {
    const r = await runTask({ store, mode: 'scan', url: res.scan.url }, { timeout: 90_000 });
    if (r.status === 'ok') {
      items = items.concat(normalizeScanned(store, r.items || []));
    } else if (r.status === 'notLoggedIn') {
      loggedOutNow = true;
      await markLoggedOut(store);
      items = items.concat(state.games[store]?.filter((i) => i.scanned) || []);
    } else {
      await log(`[${store}] scan: ${r.message || r.status}`, 'error');
      items = items.concat(state.games[store]?.filter((i) => i.scanned) || []);
    }
  } else if (res.scan) {
    items = items.concat(state.games[store]?.filter((i) => i.scanned) || []);
  }

  const games = (await local.get('games')).games || {};
  games[store] = dedupe(items);
  await patch({ games });

  if (loggedOutNow) return;
  if (loginBackoff) {
    await log(`[${store}] skipped claiming — waiting for you to log in`);
    return;
  }
  await updateStoreStatus(store, 'ok');
  if (!settings.autoClaim && !force) return;

  for (const item of games[store]) {
    const fresh = await getAll();
    if (item.status !== 'available' || fresh.claimed[item.key]) continue;
    if ((fresh.attempts[item.key]?.count || 0) >= MAX_ATTEMPTS) continue;
    const r = await claimItem(item);
    if (r.status === 'claimed') newlyClaimed.push(item);
    if (r.status === 'notLoggedIn') break;
  }
}

function normalizeScanned(store, list) {
  return list
    .filter((i) => i && i.title)
    .map((i) => ({
      key: `${store}:${i.id || slugify(i.title)}`,
      store,
      id: i.id || slugify(i.title),
      title: i.title,
      url: i.url,
      image: i.image || '',
      description: i.description || '',
      endDate: i.endDate || null,
      status: i.claimed ? 'owned' : i.external ? 'external' : 'available',
      note: i.external ? i.note || 'Claim code on another store' : i.note || '',
      mode: i.mode,
      scanned: true,
    }));
}

const slugify = (s) =>
  String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

function dedupe(items) {
  const seen = new Map();
  for (const i of items) if (!seen.has(i.key)) seen.set(i.key, i);
  return [...seen.values()];
}

async function markLoggedOut(store) {
  await updateStoreStatus(store, 'notLoggedIn', 'Not logged in');
  await log(`[${store}] not logged in`, 'error');
  notify(
    `fgc-login-${store}`,
    `Log in to ${STORES[store].name}`,
    `Free Game Claimer uses your existing ${STORES[store].name} login. Click here to sign in.`
  );
}

async function claimItem(item) {
  await setRunning(`Claiming ${item.title}…`);
  await log(`[${item.store}] claiming "${item.title}"`);
  const r = await runTask({ store: item.store, mode: 'claim', url: item.url, item }, { timeout: 150_000 });
  const { claimed, attempts } = await getAll();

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
      await log(`[${item.store}] ${r.status === 'claimed' ? 'claimed' : 'already owned'}: "${item.title}"`);
      break;
    case 'notLoggedIn':
      await markLoggedOut(item.store);
      break;
    case 'unavailable':
    case 'external':
      attempts[item.key] = { count: MAX_ATTEMPTS, at: Date.now(), status: r.status, message: r.message || '' };
      await log(`[${item.store}] "${item.title}": ${r.message || r.status}`);
      break;
    default: {
      const prev = attempts[item.key]?.count || 0;
      attempts[item.key] = { count: prev + 1, at: Date.now(), status: r.status, message: r.message || '' };
      await log(`[${item.store}] failed "${item.title}": ${r.message || r.status}`, 'error');
    }
  }
  await patch({ claimed, attempts });
  return r;
}

async function claimOne(key) {
  await booted;
  if (busy) return;
  const { games, attempts } = await getAll();
  const item = Object.values(games).flat().find((i) => i.key === key);
  if (!item) return;
  delete attempts[key];
  await patch({ attempts });

  busy = true;
  runStartedAt = Date.now();
  keepAlive(true);
  try {
    if (!(await hasHostPermissions())) return;
    const r = await claimItem(item);
    if (r.status === 'claimed') notify('fgc-claimed', 'Game claimed', `${item.title} (${STORES[item.store].short})`);
  } finally {
    await patch({ running: null });
    await closeClaimWindow();
    keepAlive(false);
    busy = false;
    updateBadge();
  }
}

/* ---------------------------------------------------- badge & notices */

async function updateBadge() {
  try {
    const { settings, games, claimed, attempts, storeStatus } = await getAll();
    const permsOk = await hasHostPermissions();
    const loginNeeded = STORE_ORDER.some(
      (s) => settings.stores[s] && storeStatus[s]?.status === 'notLoggedIn'
    );
    const waiting = STORE_ORDER.filter((s) => settings.stores[s])
      .flatMap((s) => games[s] || [])
      .filter(
        (i) =>
          i.status === 'available' &&
          !claimed[i.key] &&
          (attempts[i.key]?.count || 0) < MAX_ATTEMPTS
      ).length;

    let text = '';
    let color = '#22c55e';
    if (!permsOk || loginNeeded) {
      text = '!';
      color = '#f59e0b';
    } else if (waiting) {
      text = String(waiting);
    }
    await api.action.setBadgeText({ text });
    await api.action.setBadgeBackgroundColor({ color });
  } catch {}
}

async function notify(id, title, message) {
  const { settings } = await getAll();
  if (!settings.notifications) return;
  try {
    await api.notifications.create(id, {
      type: 'basic',
      iconUrl: api.runtime.getURL('icons/icon-128.png'),
      title,
      message,
    });
  } catch {}
}

api.notifications.onClicked.addListener(async (id) => {
  if (id.startsWith('fgc-login-')) {
    const store = id.slice('fgc-login-'.length);
    if (STORES[store]) await api.tabs.create({ url: STORES[store].loginUrl });
  } else if (id.startsWith('fgc-attn-')) {
    const tabId = Number(id.slice('fgc-attn-'.length));
    try {
      const tab = await api.tabs.update(tabId, { active: true });
      await api.windows.update(tab.windowId, { focused: true, state: 'normal' });
    } catch {}
  }
  api.notifications.clear(id);
});

/* ---------------------------------------------------------- worker boot */
// If the worker was restarted mid-run, the old run is gone: clean up.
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
