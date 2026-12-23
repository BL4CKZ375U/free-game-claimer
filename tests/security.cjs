// Security checks against the built extension (run `npm run build` first):
// the CSP lock, locked-down messaging, and no site access outside the claim tabs.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { WORK, testBuild, launchOptions } = require('./helpers.cjs');

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

(async () => {
  const ext = testBuild('ext-security');
  const profile = path.join(WORK, 'profile-security');
  fs.rmSync(profile, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(profile, launchOptions(ext));
  const outbound = [];
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    outbound.push(u.host);
    if (u.host === 'store.steampowered.com') {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Steam</title><body>store page</body>' });
    }
    if (u.host === 'evil.example') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>evil</title>' });
    return route.fulfill({ status: 404, body: '' });
  });

  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  for (let i = 0; i < 50; i++) {
    const { settings } = await sw.evaluate(() => chrome.storage.local.get('settings'));
    if (settings) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  await sw.evaluate(() => chrome.alarms.clear('fgc-soon'));

  // 1. CSP: the background can't connect to non-store hosts, but can reach stores.
  const evil = await sw.evaluate(() => fetch('https://evil.example/steal').then(() => 'sent', (e) => 'blocked: ' + e.message));
  check('Background cannot fetch a non-store host', evil.startsWith('blocked'), evil);
  const beacon = await sw.evaluate(() => fetch('https://www.google-analytics.com/collect', { method: 'POST', body: 'x' }).then(() => 'sent', () => 'blocked'));
  check('Background cannot reach analytics hosts', beacon === 'blocked');
  const ok = await sw.evaluate(() => fetch('https://store.steampowered.com/').then((r) => 'status ' + r.status, (e) => 'blocked: ' + e.message));
  check('Background can still reach a store host', ok.startsWith('status'), ok);
  check('No request left for a non-store host', !outbound.includes('evil.example') && !outbound.includes('www.google-analytics.com'), [...new Set(outbound)].join(','));

  // 2. Popup CSP: the popup can't fetch elsewhere either, and loads.
  const popup = await ctx.newPage();
  const popupErrors = [];
  popup.on('pageerror', (e) => popupErrors.push(e.message));
  await popup.goto(`chrome-extension://${id}/popup/popup.html`);
  const popupFetch = await popup.evaluate(() => fetch('https://evil.example/').then(() => 'sent', () => 'blocked'));
  check('Popup cannot fetch a non-store host', popupFetch === 'blocked');
  check('Popup runs without errors under the CSP', popupErrors.length === 0, popupErrors.join('; '));

  // 3. A script in a normal (non-claim) store tab can't use popup commands or get task data.
  const page = await ctx.newPage();
  await page.goto('https://store.steampowered.com/app/1/');
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'https://store.steampowered.com/*' }))[0].id);
  const before = await sw.evaluate(() => chrome.storage.local.get(['settings', 'claimed']));
  const replies = await sw.evaluate(async (tabId) => {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId },
      func: async () => {
        const send = (m) => chrome.runtime.sendMessage(m).catch((e) => 'err: ' + e.message);
        return {
          hello: await send({ type: 'fgc:hello' }),
          save: await send({ type: 'fgc:saveSettings', settings: { stores: { epic: false }, interval: 'manual', evil: 'x' } }),
          reset: await send({ type: 'fgc:resetHistory' }),
          result: await send({ type: 'fgc:result', taskId: 'guess', result: { status: 'claimed' } }),
          storage: typeof chrome.storage?.session?.get === 'function'
            ? await chrome.storage.session.get(null).then((v) => 'readable: ' + JSON.stringify(v), (e) => 'denied')
            : 'no api',
        };
      },
    });
    return r.result;
  }, tabId);
  const after = await sw.evaluate(() => chrome.storage.local.get(['settings', 'claimed']));
  check('Non-claim tab gets no task data from hello', replies.hello === null, JSON.stringify(replies.hello));
  check('Page script cannot change settings', JSON.stringify(before.settings) === JSON.stringify(after.settings) && replies.save === null);
  check('Page script cannot reset history', replies.reset === null);
  check('Page script cannot fake a result for a task', replies.result === null || replies.result?.ok === false, JSON.stringify(replies.result));
  check('Page scripts cannot read session storage (task data)', replies.storage !== undefined && !String(replies.storage).startsWith('readable'), replies.storage);

  // 4. The popup's own commands still work, and settings are sanitized.
  const saved = await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'fgc:saveSettings', settings: { interval: 'bogus', dailyHour: 99, tabMode: 'evil', evilKey: 'x', stores: { epic: 'yes', steam: false } } }));
  const s = (await sw.evaluate(() => chrome.storage.local.get('settings'))).settings;
  check('Popup can save settings', saved?.ok === true);
  check('Saved settings are sanitized', s.interval === '6h' && s.dailyHour === 23 && s.tabMode === 'tab' && !('evilKey' in s) && s.stores.epic === true && s.stores.steam === false, JSON.stringify({ i: s.interval, h: s.dailyHour, t: s.tabMode, e: s.stores.epic }));

  // 5. A stored game with a foreign link is never opened or scripted.
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    settings.stores.steam = true;
    await chrome.storage.local.set({ settings, games: { steam: [{ key: 'steam:evil', store: 'steam', title: 'Evil', url: 'https://evil.example/app/1/', status: 'available' }] } });
  });
  const tabsBefore = ctx.pages().length;
  await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'fgc:claim', key: 'steam:evil' }));
  await popup.waitForTimeout(1500);
  const att = (await sw.evaluate(() => chrome.storage.local.get('attempts'))).attempts['steam:evil'];
  check('Claim refuses a link outside the store', /Refused/.test(att?.message || ''), att?.message);
  check('No tab opened for the foreign link', ctx.pages().length === tabsBefore && !ctx.pages().some((p) => p.url().includes('evil.example')));

  // 6. The popup never opens javascript: links from a feed.
  await sw.evaluate(() => chrome.storage.local.set({ games: { other: [{ key: 'other:1', store: 'other', title: 'JS link', url: 'javascript:alert(document.cookie)', status: 'manual' }] } }));
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    settings.stores.other = true;
    await chrome.storage.local.set({ settings });
  });
  await popup.reload();
  await popup.waitForTimeout(500);
  const pagesBefore = ctx.pages().length;
  const card = popup.locator('.game', { hasText: 'JS link' });
  if (await card.count()) await card.click();
  await popup.waitForTimeout(500);
  check('Popup does not open javascript: links', ctx.pages().length === pagesBefore);

  // 7. Manifest: no cookie/webRequest/tabs permission, no web-accessible resources, external messaging closed.
  const m = await sw.evaluate(() => chrome.runtime.getManifest());
  check('No cookies / webRequest / tabs / history permission', !m.permissions.some((p) => ['cookies', 'webRequest', 'tabs', 'history', '<all_urls>'].includes(p)), m.permissions.join(','));
  check('No web-accessible resources', !m.web_accessible_resources);
  check('No externally_connectable key (no Chrome warning)', !('externally_connectable' in m));
  const extMsg = await page.evaluate((id) => new Promise((res) => {
    try { chrome.runtime.sendMessage(id, { type: 'fgc:runNow' }, () => res(chrome.runtime.lastError ? 'rejected' : 'delivered')); } catch (e) { res('rejected'); }
  }), id).catch(() => 'rejected');
  check('A website cannot message it', extMsg === 'rejected', extMsg);

  await ctx.close();
  const failed = results.filter((r) => !r).length;
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 2 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
