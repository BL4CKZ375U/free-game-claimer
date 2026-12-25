// Claim tabs: the background tabs the extension opens for a task, the page scripts it
// injects into them (and nowhere else), and keeping the worker awake meanwhile.
import { STORES, isStoreUrl } from '../shared/constants.js';
import { api, getAll, session, IS_FIREFOX } from './storage.js';

// Chrome stops an idle service worker after ~30 s; an extension API call resets that timer.
let keepAliveTimer = null;
export function keepAlive(on) {
  clearInterval(keepAliveTimer);
  keepAliveTimer = on ? setInterval(() => api.runtime.getPlatformInfo(), 20_000) : null;
}

export async function sleepAwake(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, Math.min(15_000, end - Date.now())));
    await api.runtime.getPlatformInfo();
  }
}

/* ------------------------------------------------------------ claim tabs */
// Store scripts are injected only into tabs this extension opened for a task,
// so nothing runs while you browse the stores yourself.

export const pending = new Map(); // taskId -> { resolve, deadline, tabId, task, attention, waitingFrame }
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

export async function lookupTask(tabId) {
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
export async function focusTab(tabId, extra = {}) {
  const tab = await api.tabs.update(tabId, { active: true, ...extra });
  if (!api.windows) return tab;
  const win = await api.windows.get(tab.windowId);
  await api.windows.update(tab.windowId, win.state === 'minimized' ? { focused: true, state: 'normal' } : { focused: true });
  return tab;
}

export async function closeClaimWindow() {
  if (claimWindowId === null) return;
  try {
    await api.windows.remove(claimWindowId);
  } catch {}
  claimWindowId = null;
}

/** Opens task.url in a background tab and waits for the page script's result. */
export async function runTask(task, { timeout = 120_000 } = {}) {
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
  // Chrome can unload ("discard") background tabs to save memory (Memory Saver): a
  // claim tab must stay loaded while it works. Firefox may not support this; ignored then.
  api.tabs.update(tab.id, { autoDiscardable: false }).catch(() => {});
  // The tab is created blank and then sent to the store. On a slow or busy machine the
  // browser can finish the blank page after the store page started loading, which
  // cancels it and leaves the tab blank. Until the page script has checked in, a tab
  // that isn't loading and isn't on a store page (its address is hidden from the
  // extension then) is sent to the store again, up to 3 times. After the check-in the
  // tab is never redirected: logins and checkouts can take it elsewhere.
  let resent = 0;
  let sentAt = Date.now();
  const reinject = setInterval(async () => {
    const p = pending.get(fullTask.id);
    if (p && !p.hello && resent < 3 && Date.now() - sentAt > 6000) {
      const t = await api.tabs.get(tab.id).catch(() => null);
      // Chrome reports such a tab as "unloaded" (or "complete"), never "loading".
      if (t && t.status !== 'loading' && !t.url && !t.pendingUrl) {
        resent++;
        sentAt = Date.now();
        api.tabs.update(tab.id, { url: task.url }).catch(() => {});
        return;
      }
    }
    inject(tab.id, fullTask);
  }, 4000);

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
        blocked: p.attention && p.reason === 'captcha',
      });
    }
  }
}, 2000);

api.tabs.onRemoved.addListener((tabId) => {
  for (const [, p] of pending) if (p.tabId === tabId) p.resolve({ status: 'cancelled', message: 'Tab was closed' });
});
