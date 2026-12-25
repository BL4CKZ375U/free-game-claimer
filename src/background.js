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
  EPIC_LIMIT_MS,
  ITCH_MAX_PER_CHECK,
  ITCH_PAUSE_MS,
  STOVE_PAUSE_MS,
  PRIME_DESTINATIONS,
  RATE_SNOOZE_MS,
  RATE_MAX_ASKS,
  originsFor,
  isStoreUrl,
  safeRedeemUrl,
  safeImage,
  safeLink,
} from './shared/constants.js';
import { storedText, storeName, storeShort, t, tn } from './shared/i18n.js';
import { discover } from './stores.js';
import { verifySteam, verifyGogGiveaway } from './stores/verify.js';
import { api, local, session, getAll, patch, log, updateStoreStatus, mergeSettings } from './background/storage.js';
import { missedCheck, plannedTime } from './background/schedule.js';
import { keepAlive, sleepAwake, pending, lookupTask, focusTab, closeClaimWindow, runTask } from './background/tabs.js';

const ALARM_PERIODIC = 'fgc-check';
const ALARM_SOON = 'fgc-soon';

/* -------------------------------------------------------------- schedule */

async function setupAlarm(settings, { reset = false } = {}) {
  const minutes = INTERVALS[settings.interval]?.minutes || 0;
  const existing = await api.alarms.get(ALARM_PERIODIC);
  if (!minutes) {
    if (existing) await api.alarms.clear(ALARM_PERIODIC);
    return;
  }
  if (settings.interval === 'weekly') {
    // The hour is compared too: summer time moves it. One that's due or overdue is left to fire.
    const at = existing && new Date(existing.scheduledTime);
    const same = at && at.getDay() === settings.weeklyDay && at.getHours() === settings.dailyHour;
    if (existing && existing.periodInMinutes === minutes && same && !reset) return;
    await api.alarms.create(ALARM_PERIODIC, { when: plannedTime(settings), periodInMinutes: minutes });
    return;
  }
  if (settings.interval === 'daily') {
    const hour = Number(settings.dailyHour) || 0;
    const sameHour = existing && new Date(existing.scheduledTime).getHours() === hour;
    if (existing && existing.periodInMinutes === 1440 && sameHour && !reset) return;
    await api.alarms.create(ALARM_PERIODIC, { when: plannedTime(settings), periodInMinutes: 1440 });
    return;
  }
  if (existing && existing.periodInMinutes === minutes && !reset) return;
  await api.alarms.create(ALARM_PERIODIC, { delayInMinutes: minutes, periodInMinutes: minutes });
}

const runSoon = (delayMinutes = 1) => api.alarms.create(ALARM_SOON, { delayInMinutes: delayMinutes });

api.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
  const { settings } = await getAll();
  await patch({ settings });
  // "What's new" in the popup, once, after an update to a new version (not on install).
  const m = api.runtime.getManifest();
  const version = /** @type {any} */ (m).version_name || m.version;
  if (reason === 'update' && previousVersion && previousVersion !== m.version) await patch({ whatsNew: { version, at: Date.now() } });
  await setupAlarm(settings, { reset: true });
  // 2.1.0-rc.5 and earlier could start this pause by mistake; a real one is found again in one try.
  if (reason === 'update') await local.remove('epicLimitUntil');
  // Leave time to log in to the stores before the first automatic check.
  if (reason === 'install') await runSoon(10);
  updateBadge();
});

api.runtime.onStartup.addListener(async () => {
  const { settings } = await getAll();
  await setupAlarm(settings);
  // A check that was due while the browser was closed is made up for, also with "at browser
  // start" off (Firefox forgets alarms, and a weekly one would be a week late).
  const { lastFull } = await local.get('lastFull');
  const missed = missedCheck(settings, lastFull);
  if (settings.interval !== 'manual' && (settings.runOnStartup || settings.interval === 'startup' || missed)) await runSoon(1);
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
      const p = pending.get(task.id);
      if (p) p.hello = true; // checked in: the tab is on the store page (see runTask)
      // The frame that needed the user has loaded a new page: Cloudflare's check was passed.
      if (p && p.waitingFrame === sender.frameId) await attentionDone(p);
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
      const reason = Object.hasOwn(ATTENTION, msg.reason) ? msg.reason : 'captcha';
      const waiting = p.waitingFrame !== undefined;
      p.reason = reason;
      // Some checks come back however often they're passed: don't hold up the other stores for them.
      if (reason === 'captcha' && !waiting && (p.checks = (p.checks || 0) + 1) > MAX_CHECKS) {
        p.resolve({ status: 'needsAttention', message: 'The security check keeps coming back', blocked: true });
        return { ok: false };
      }
      p.deadline = Math.max(p.deadline, Date.now() + 10 * 60_000);
      showBanner(p.tabId, reason);
      p.waitingFrame = sender.frameId;
      if (!p.attention) p.attentionAt = Date.now();
      p.attention = true;
      if (!waiting) {
        await log(`[${p.task.store}] needs you: ${reason}`);
        try {
          await focusTab(p.tabId, { muted: false });
        } catch {}
        notify(
          `fgc-attn-${p.tabId}`,
          t('needsYou', storeName(p.task.store)),
          t(ATTENTION[reason])
        );
      }
      return { ok: true };
    }
    case 'fgc:attentionDone': {
      const p = pendingForSender(msg, sender);
      if (p && p.waitingFrame === sender.frameId) await attentionDone(p);
      return { ok: !!p };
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

/** Shows the "needs you" bar in a claim tab, or takes it away (no reason). */
// Why a page script can ask for the user, and the message for each.
const MAX_CHECKS = 3; // security checks in one claim
const ATTENTION = { captcha: 'attnCaptcha', epicGate: 'attnEpicGate', fabEula: 'attnFabEula', stoveTerms: 'attnStoveTerms' };

function showBanner(tabId, reason = '') {
  api.tabs.sendMessage(tabId, { type: 'fgc:banner', reason }, { frameId: 0 }).catch(() => {});
}

/** The user has done what the claim tab asked for: the claim carries on. */
async function attentionDone(p) {
  p.waitingFrame = undefined;
  showBanner(p.tabId);
  api.notifications.clear(`fgc-attn-${p.tabId}`);
  await log(`[${p.task.store}] thanks, carrying on`);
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
    case 'fgc:testNotify': {
      const error = await notify('fgc-test', t('testTitle'), t('testText'));
      return error ? { ok: false, error: error.slice(0, 160) } : { ok: true };
    }
    case 'fgc:dismissWhatsNew':
      await local.remove('whatsNew');
      return { ok: true };
    case 'fgc:autoClaimAnswer':
      return answerAutoClaimAsk(msg.answer);
    case 'fgc:rateAnswer':
      return answerRateAsk(msg.answer);
    case 'fgc:resetHistory':
      await patch({ claimed: {}, attempts: {}, storeStatus: {}, log: [], seen: {} });
      await local.remove('epicLimitUntil');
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
  'needsAttention', 'timeout', 'cancelled', 'error', 'notOwned', 'limited',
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
  if (typeof r.prize === 'string') out.prize = clip(r.prize, 80); // IndieGala's wheel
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
// `waitUntil` + `waitStore`: a pause the popup counts down ("Waiting 41 s before …").
const setRunning = (message, extra = {}) => patch({ running: { startedAt: runStartedAt, message, ...extra } });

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
    const { settings, games: lists } = await getAll();
    const ctx = { force, claimed: [], newItems: [], lastEpicClaimAt: 0, lastFabClaimAt: 0, lastItchClaimAt: 0, lastStoveClaimAt: 0, itchTabs: 0 };
    await setRunning(t('checkingStores'));
    if (!only) await patch({ lastFull: Date.now() });
    await log(only ? `Checking ${only.map((s) => STORES[s].name).join(', ')} again (you logged in)` : `Check started (${trigger === 'manual' ? 'manual' : 'scheduled'})`);

    // Look up every store's list at once: these are background requests to different
    // sites, with no tabs. Claims, scan tabs and the pauses between claims stay one
    // at a time, in store order, as before.
    ctx.discovered = new Map();
    ctx.listed = new Set(); // stores whose turn has written their list
    const stores = (only || STORE_ORDER).filter((s) => settings.stores[s]);
    await Promise.all(
      stores.map(async (store) => {
        if (!(await hasAccess(store))) return;
        const found = (async () => discover[store](settings, lists[store]))().then(
          // async wrapper: some lookups (Prime, Fab) answer straight away, not with a promise
          (value) => ({ value }),
          (error) => ({ error })
        );
        ctx.discovered.set(store, found);
        found.then((f) => showEarly(store, f, ctx)).catch(() => {});
      })
    );

    const checkStore = async (store) => {
      if (!settings.stores[store]) return;
      if (!(await hasAccess(store))) {
        await updateStoreStatus(store, 'noAccess', 'Site access not granted');
        return;
      }
      try {
        await processStore(store, settings, ctx);
        if (store === 'indiegala' && settings.indiegalaWheel) await spinWheel(settings);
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
        tn('claimedGames', ctx.claimed.length),
        ctx.claimed.map((i) => `${i.title} (${storeShort(i.store)})`).join('\n')
      );
    }
    if (ctx.newItems.length && settings.notifyNew) {
      notify(
        'fgc-new',
        tn('newGames', ctx.newItems.length),
        ctx.newItems.slice(0, 6).map((i) => `${i.title} (${storeShort(i.store)})`).join('\n')
      );
    }
    await askAutoClaim(trigger);
  });
}

/* ------------------------------------------------ "claim automatically?" */
// With automatic claiming off, a check that leaves free games waiting asks the user,
// in the popup, whether to turn it on. "Not now" waits a few days; "Don't ask again"
// is for good (Settings still has the switch).
const ASK_SNOOZE_MS = 3 * 24 * 3600_000;

async function askAutoClaim(trigger) {
  const { settings, games, claimed, ignored } = await getAll();
  const { autoClaimAsk: ask = {} } = await local.get('autoClaimAsk');
  if (settings.autoClaim || ask.never) return;
  if (Date.now() < (ask.snoozedUntil || 0)) return;
  const waiting = STORE_ORDER.filter((s) => settings.stores[s] && !STORES[s].notifyOnly)
    .flatMap((s) => games[s] || [])
    .filter((g) => g.status === 'available' && !g.regionLocked && !claimed[g.key] && !ignored[g.key]).length;
  if (!waiting) {
    if (ask.pending) await patch({ autoClaimAsk: { ...ask, pending: null } });
    return;
  }
  await patch({ autoClaimAsk: { ...ask, pending: { at: Date.now(), count: waiting } } });
  // A scheduled check runs with the popup closed: say so once, not on every check.
  if (!ask.pending && trigger !== 'manual') {
    notify(
      'fgc-autoclaim',
      tn('gamesWaiting', waiting),
      t('waitingText')
    );
  }
}

async function answerAutoClaimAsk(answer) {
  const { autoClaimAsk: ask = {} } = await local.get('autoClaimAsk');
  if (answer === 'on') {
    const { settings } = await getAll();
    await patch({ settings: { ...settings, autoClaim: true }, autoClaimAsk: { ...ask, pending: null } });
    await log('Automatic claiming turned on');
    runAll('manual', { force: true }); // claim what's waiting now; the popup shows the progress
  } else if (answer === 'later') {
    await patch({ autoClaimAsk: { ...ask, pending: null, snoozedUntil: Date.now() + ASK_SNOOZE_MS } });
  } else if (answer === 'never') {
    await patch({ autoClaimAsk: { ...ask, pending: null, never: true } });
  } else {
    return { ok: false };
  }
  return { ok: true };
}

/** The popup's "rate us" card: only "Not now" lets it ask again, and only once more. */
async function answerRateAsk(answer) {
  if (!['rate', 'later', 'never'].includes(answer)) return { ok: false };
  const { rateAsk: ask = {} } = await local.get('rateAsk');
  const asked = (ask.asked || 0) + 1;
  const again = answer === 'later' && asked < RATE_MAX_ASKS;
  await patch({ rateAsk: again ? { asked, snoozedUntil: Date.now() + RATE_SNOOZE_MS } : { asked, never: true } });
  return { ok: true };
}

// The game lists are read-modify-written by several stores at once (see runAll's early
// lists): one write at a time, or a store's list could overwrite another's.
let gamesQueue = Promise.resolve();
function writeStoreList(store, items) {
  // Links and images from feeds and pages: https only, nothing else is kept.
  for (const item of items) {
    item.url = safeLink(item.url);
    item.image = safeImage(item.image);
  }
  const list = dedupe(items.filter((i) => i.url));
  const write = gamesQueue.then(async () => {
    const { games = {} } = await local.get('games');
    games[store] = list;
    await patch({ games });
  });
  gamesQueue = write.catch(() => {});
  return write.then(() => list);
}

/**
 * Shows a store's list in the popup as soon as its lookup is done, before its turn
 * to claim comes (claims still go store by store). Page scans (Prime, Fab) only come
 * at the store's turn: until then their previous scan stays listed.
 */
async function showEarly(store, found, ctx) {
  if (found.error || ctx.listed.has(store)) return;
  const { games = {}, seen = {} } = await local.get(['games', 'seen']);
  if (ctx.listed.has(store)) return; // its turn came meanwhile: that list is newer
  const previousScanned = found.value.scan ? (games[store] || []).filter((i) => i.scanned) : [];
  const items = (found.value.items || []).map((i) => ({ ...i, firstSeen: seen[i.key] || Date.now() }));
  if (!items.length && !previousScanned.length) return;
  await writeStoreList(store, items.concat(previousScanned));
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

  await setRunning(t('checkingStore', storeName(store)));
  // Started at the beginning of the run (see runAll); a re-check looks again.
  const early = ctx.discovered?.get(store);
  ctx.discovered?.delete(store);
  const found = early ? await early : { value: await discover[store](settings, state.games[store]) };
  if (found.error) throw found.error;
  const res = found.value;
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

  // The same game from GamerPower and from itch.io's own list: once is enough.
  if (store === 'other' && settings.stores.itch) {
    const own = new Set([...(state.games.itch || []), ...Object.values(state.claimed).filter((c) => c.store === 'itch')].map((i) => slugify(i.title)));
    items = items.filter((i) => !(/itch\.io/.test(i.note) && own.has(slugify(i.title))));
  }

  // When each item was first seen, for "New" tags and notifications.
  const { seen = {} } = await local.get('seen');
  const firstRun = Object.keys(seen).length === 0;
  for (const item of items) {
    if (!seen[item.key]) {
      seen[item.key] = Date.now();
      if (!firstRun && ['available', 'manual', 'upcoming'].includes(item.status) && !item.regionLocked && !state.claimed[item.key]) {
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

  // "Ended" or "not free" was about an earlier sale of the same game (itch.io, STOVE): try the new one.
  const { attempts } = await getAll();
  const oldSale = items.filter((i) => i.saleId && attempts[i.key]?.saleId && attempts[i.key].saleId !== i.saleId);
  if (oldSale.length) {
    for (const i of oldSale) delete attempts[i.key];
    await patch({ attempts });
  }

  const list = await writeStoreList(store, items);
  ctx.listed?.add(store);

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
  if (store === 'epic') {
    const { epicLimitUntil } = await local.get('epicLimitUntil');
    if (epicLimitUntil > Date.now()) {
      await log('[epic] not claiming: Epic said this account can\'t take more free games for now');
      return;
    }
  }

  // itch.io lists more than one check claims: games that failed before go last, or they could take every turn.
  const failed = (i) => (store === 'itch' && state.attempts[i.key] ? 1 : 0);
  for (const item of [...list].sort((a, b) => failed(a) - failed(b))) {
    const fresh = await getAll();
    if (item.status !== 'available' || fresh.claimed[item.key] || fresh.ignored[item.key]) continue;
    if (!canTryAgain(fresh.attempts[item.key])) continue;
    if (item.regionLocked) {
      // Looked up again on every check, so it isn't an attempt; "Try anyway" still opens the page.
      await log(`[${store}] skipped "${item.title}": not sold in your region`);
      continue;
    }
    if (store === 'itch' && ctx.itchTabs >= ITCH_MAX_PER_CHECK) {
      await log(`[itch] ${ITCH_MAX_PER_CHECK} games tried in this check; the rest wait for the next one`);
      break;
    }
    if (store === 'prime' && !fresh.settings.primeDestinations?.[item.destination || 'aga']) continue;

    if (store === 'epic' && settings.epicPace && ctx.lastEpicClaimAt) {
      const [min, max] = EPIC_PAUSE_MS;
      const wait = min + Math.floor(Math.random() * (max - min));
      await setRunning(t('waitBeforeClaim', Math.round(wait / 1000), 'Epic'), { waitUntil: Date.now() + wait, waitStore: 'epic' });
      await sleepAwake(wait);
    }
    if (store === 'fab' && ctx.lastFabClaimAt) {
      const [min, max] = FAB_PAUSE_MS;
      const wait = min + Math.floor(Math.random() * (max - min));
      await setRunning(t('waitBeforeClaim', Math.round(wait / 1000), 'Fab'), { waitUntil: Date.now() + wait, waitStore: 'fab' });
      await sleepAwake(wait);
    }
    if (store === 'itch' && ctx.lastItchClaimAt) {
      const [min, max] = ITCH_PAUSE_MS;
      const wait = min + Math.floor(Math.random() * (max - min));
      await setRunning(t('waitBeforeClaim', Math.round(wait / 1000), 'itch.io'), { waitUntil: Date.now() + wait, waitStore: 'itch' });
      await sleepAwake(wait);
    }
    if (store === 'stove' && ctx.lastStoveClaimAt) {
      const [min, max] = STOVE_PAUSE_MS;
      const wait = min + Math.floor(Math.random() * (max - min));
      await setRunning(t('waitBeforeClaim', Math.round(wait / 1000), 'STOVE'), { waitUntil: Date.now() + wait, waitStore: 'stove' });
      await sleepAwake(wait);
    }
    const r = await claimItem(item);
    if (store === 'stove') ctx.lastStoveClaimAt = r.status === 'claimed' ? Date.now() : 0;
    if (store === 'itch') {
      ctx.itchTabs++;
      ctx.lastItchClaimAt = r.status === 'claimed' ? Date.now() : 0;
    }
    if (store === 'epic') ctx.lastEpicClaimAt = Date.now();
    // Only after a real checkout: owned assets are just a page visit.
    if (store === 'fab' && r.status === 'claimed') ctx.lastFabClaimAt = Date.now();
    if (r.status === 'claimed') ctx.claimed.push(item);
    if (r.status === 'notLoggedIn' || r.status === 'limited') break;
    if (r.blocked) {
      await log(`[${store}] stopping for now: a security check is in the way. The other stores go on`);
      break;
    }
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
    t('logInTo', storeName(store)),
    t('logInText', storeName(store))
  );
}

async function addCode(entry) {
  const { codes = [] } = await local.get('codes');
  if (codes.some((c) => c.code === entry.code)) return;
  codes.unshift({ ...entry, at: Date.now(), redeemed: false });
  await patch({ codes: codes.slice(0, 200) });
}

async function claimItem(item) {
  await setRunning(t('claimingGame', item.title));
  await log(`[${item.store}] claiming "${item.title}"`);
  // The page script never sees the settings; Fab and STOVE only get the one choice they act on.
  const { settings: now } = await getAll();
  const data =
    item.store === 'fab' ? { acceptEula: now.fabAcceptEula === true } : item.store === 'stove' ? { acceptTerms: now.stoveAcceptTerms === true } : undefined;
  const r = await runTask(
    { store: item.store, mode: 'claim', url: item.url, item, data },
    { timeout: item.store === 'epic' ? 240_000 : 150_000 }
  );
  const { claimed, attempts, settings } = await getAll();

  if (r.code) {
    const dest = PRIME_DESTINATIONS[item.destination] || ''; // '' = unknown
    await addCode({
      key: item.key,
      title: r.title || item.title,
      code: r.code,
      destination: item.destination || '',
      destinationName: dest,
      url: safeRedeemUrl(r.redeemUrl, item.destination),
    });
    await log(`[${item.store}] code for "${item.title}" saved (redeem on ${dest || 'another store'})`);
    if (item.destination === 'gog' && settings.primeRedeemGog && (await hasAccess('gog'))) {
      await redeemOnGog(r.code, r.title || item.title);
    } else if (settings.notifyClaimed) {
      notify(`fgc-code-${item.key}`, t('codeReady'), t('codeReadyText', item.title, dest || t('theStore')));
    }
  }

  // The store said it worked: check the library before calling it claimed.
  let check = 'skipped';
  if (r.status === 'claimed') {
    check = await verifyClaim(item);
    if (check === 'notOwned') {
      r.status = 'unconfirmed';
      r.message = "The store reported success, but the game isn't in your library. It will be tried again.";
    }
  }

  // Epic can say "no more free games" about an order that did go through: the library decides.
  if (r.status === 'limited' && (await verifyClaim(item)) === 'owned') {
    check = 'owned';
    r.status = 'claimed';
    r.message = '';
  }
  // More tries only make it worse; "Claim now" still works.
  if (r.status === 'limited') await patch({ epicLimitUntil: Date.now() + EPIC_LIMIT_MS });
  else if (['claimed', 'owned'].includes(r.status) && item.store === 'epic') await local.remove('epicLimitUntil');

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
        // true: seen in the library after the claim; false: couldn't check; absent: no check for this store.
        ...(check === 'owned' ? { verified: true } : check === 'unknown' ? { verified: false } : {}),
      };
      delete attempts[item.key];
      await log(
        `[${item.store}] ${r.status === 'claimed' ? 'claimed' : 'already in library'}: "${item.title}"` +
          (check === 'owned' ? ' (checked: in your library)' : check === 'unknown' ? " (couldn't double-check the library)" : '')
      );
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
      notify(`fgc-link-${item.key}`, t('linkNeeded'), `${item.title}: ${storedText(r.message) || t('noteLinkAccount')}`);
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
  // Which sale it was about: a later sale of the same game (itch.io, STOVE) starts afresh (see processStore).
  if (item.saleId && attempts[item.key]) attempts[item.key].saleId = item.saleId;
  await patch({ claimed, attempts });
  return r;
}

/**
 * After a claim the store called a success: is it in the library? 'owned', 'notOwned',
 * 'unknown' (couldn't tell: never undoes a claim) or 'skipped' (no check for this store).
 */
async function verifyClaim(item) {
  try {
    if (item.store === 'steam') return await verifySteam(item);
    if (item.store === 'gog' && item.key.startsWith('gog:giveaway:')) return await verifyGogGiveaway();
    if (['epic', 'itch', 'stove'].includes(item.store) && isStoreUrl(item.url, item.store)) {
      await setRunning(t('checkingLibrary', item.title));
      // The page can lag behind the order for a few seconds: look twice before saying no.
      for (const delay of [3000, 15000]) {
        await sleepAwake(delay);
        const v = await runTask({ store: item.store, mode: 'verify', url: item.url, item }, { timeout: 60_000 });
        if (v.status === 'owned') return 'owned';
        if (v.status !== 'notOwned') return 'unknown';
      }
      return 'notOwned';
    }
  } catch {
    return 'unknown';
  }
  return 'skipped';
}

function claimOne(key) {
  return withBusy(async () => {
    const { games, attempts } = await getAll();
    const item = Object.values(games).flat().find((i) => i.key === key);
    if (!item || STORES[item.store]?.notifyOnly || !(await hasAccess(item.store))) return;
    delete attempts[key];
    await patch({ attempts });
    const r = await claimItem(item);
    if (r.status === 'claimed') notify('fgc-claimed', tn('claimedGames', 1), `${item.title} (${storeShort(item.store)})`);
  });
}

/* ----------------------------------------------------------- GOG extras */

async function redeemOnGog(code, title) {
  await setRunning(t('redeemingCode', title));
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
    notify(`fgc-code-${code}`, t('codeReady'), t('codeReadyText', title, 'GOG'));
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

const HOUR_MS = 60 * 60 * 1000;
/** IndieGala's free daily wheel (its own switch, off by default). A spin isn't a game: it's never in the claim history. */
async function spinWheel(settings) {
  const { wheel, storeStatus } = await local.get(['wheel', 'storeStatus']);
  if (wheel?.nextAt > Date.now() || storeStatus?.indiegala?.status === 'notLoggedIn') return;
  // Saved before the spin, so a browser that closes halfway doesn't lead to a second one.
  const next = (hours, status) => patch({ wheel: { at: Date.now(), nextAt: Date.now() + hours * HOUR_MS, status } });
  await next(6, 'started');
  await setRunning(t('checkingStore', storeName('indiegala')));
  // Not the home page: its newsletter form has a captcha that could look like a security check.
  const r = await runTask({ store: 'indiegala', mode: 'wheel', url: 'https://www.indiegala.com/showcase' }, { timeout: 90_000 });
  if (r.status === 'notLoggedIn') {
    // Not taken as the store's login state: a slow page looks the same, and freebies check it themselves.
    await next(1, r.status);
    await log("[indiegala] wheel: the page didn't show you as logged in", 'error');
    return;
  }
  if (r.status === 'claimed') {
    await next(20, r.status);
    await log(`[indiegala] wheel spun: ${r.prize || 'prize unknown'}`, 'success');
    if (settings.notifyClaimed) notify('fgc-wheel', t('wheelSpun'), r.prize || '');
  } else if (r.status === 'owned') {
    await next(6, r.status); // already spun today; when the day starts isn't known
    await log('[indiegala] the wheel was already spun today');
  } else {
    await next(24, r.status);
    await log(`[indiegala] wheel: ${r.message || r.status}`, 'error');
  }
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
      .filter((i) => i.status === 'available' && !i.regionLocked && !claimed[i.key] && !ignored[i.key] && canTryAgain(attempts[i.key]))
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

/** Shows a system notification. Returns '' when shown, else the browser's error. */
async function notify(id, title, message) {
  try {
    await api.notifications.clear(id); // a notification with the same id would be updated silently, not shown again
    await api.notifications.create(id, {
      type: 'basic',
      iconUrl: api.runtime.getURL('icons/icon-128.png'),
      title,
      message,
    });
    return '';
  } catch (e) {
    const error = String(e?.message || e);
    await log(`Notification not shown: ${error}`, 'error');
    return error;
  }
}

api.notifications?.onClicked.addListener(async (id) => {
  if (id.startsWith('fgc-login-')) {
    const store = id.slice('fgc-login-'.length);
    if (STORES[store]) await api.tabs.create({ url: STORES[store].loginUrl });
  } else if (id === 'fgc-autoclaim') {
    try {
      await api.action.openPopup(); // where supported; otherwise the badge shows the waiting games
    } catch {}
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
