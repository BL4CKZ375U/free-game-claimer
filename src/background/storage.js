// Background storage: settings and state in storage.local, and the activity log.
import { sanitizeSettings } from '../shared/constants.js';

export const api = globalThis.browser ?? globalThis.chrome;
export const local = /** @type {FgcStorageArea} */ (api.storage.local);
export const IS_FIREFOX = typeof (/** @type {any} */ (api.runtime).getBrowserInfo) === 'function';
export const session = api.storage.session ?? null;

/* --------------------------------------------------------------- storage */

export const mergeSettings = (saved) => sanitizeSettings(saved);

export async function getAll() {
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

export const patch = (obj) => local.set(obj);

// Log writes are read-modify-write on storage: run them one at a time, or two lines
// arriving together (e.g. a page script's note and its "needs you") lose one.
let logQueue = Promise.resolve();
export function log(msg, level = 'info') {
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

export async function updateStoreStatus(store, status, message = '') {
  const { storeStatus = {} } = await local.get('storeStatus');
  storeStatus[store] = { status, message, at: Date.now() };
  await local.set({ storeStatus });
}
