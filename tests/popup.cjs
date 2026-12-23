// Popup checks on the normal build (optional sites NOT granted): switching stores on
// asks for nothing; one "Allow all" asks once for every store; a pause counts down.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { ROOT, WORK, launchOptions } = require('./helpers.cjs');

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

(async () => {
  const ext = path.join(WORK, 'ext-popup');
  fs.rmSync(ext, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'dist', 'chrome'), ext, { recursive: true });
  const profile = path.join(WORK, 'profile-popup');
  fs.rmSync(profile, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(profile, launchOptions(ext));
  await ctx.route(/^https?:/, (r) => r.fulfill({ status: 404, body: '' })); // no real site
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  for (let i = 0; i < 50; i++) {
    const { settings } = await sw.evaluate(() => chrome.storage.local.get('settings'));
    if (settings) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  await sw.evaluate(async () => {
    await chrome.alarms.clearAll();
    const { settings } = await chrome.storage.local.get('settings');
    for (const k of Object.keys(settings.stores)) settings.stores[k] = k === 'epic' || k === 'steam';
    settings.welcomeDone = true;
    await chrome.storage.local.set({ settings });
  });

  const page = await ctx.newPage();
  // Record permission requests instead of showing the browser's prompt.
  await page.addInitScript(() => {
    window.__requests = [];
    chrome.permissions.request = (p) => { window.__requests.push(p.origins); return Promise.resolve(false); };
  });
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto(`chrome-extension://${id}/popup/popup.html`);
  await page.click('.tabs button[data-tab="settings"]');
  await page.locator('#settingsRoot .store-block').first().waitFor();

  for (const name of ['GOG', 'IndieGala', 'Fab']) {
    const row = page.locator('#settingsRoot .store-block > label.row', { hasText: name }).first();
    await row.locator('input.switch').check();
    await page.waitForTimeout(400);
  }
  const requested = await page.evaluate(() => window.__requests.length);
  check('Switching three stores on shows no prompt', requested === 0, `${requested} request(s)`);

  const banner = page.locator('#settingsRoot .allow-settings');
  const text = (await banner.textContent().catch(() => '')) || '';
  check('One box lists all three stores', /GOG, IndieGala and Fab need access/.test(text), text.trim());
  check('Only one "Allow" box in the popup', (await page.locator('button', { hasText: /^Allow( all)?$/ }).count()) === 2, 'banner + settings');

  await banner.locator('button', { hasText: 'Allow all' }).click();
  await page.waitForTimeout(300);
  const reqs = await page.evaluate(() => window.__requests);
  const hosts = (reqs[0] || []).join(' ');
  check('"Allow all" asks once', reqs.length === 1, `${reqs.length} request(s)`);
  check('…for every store’s sites', /gog\.com/.test(hosts) && /indiegala\.com/.test(hosts) && /fab\.com/.test(hosts), hosts);

  // Countdown: a pause stored by the background ticks down in the status bar.
  await sw.evaluate(() => chrome.storage.local.set({
    running: { startedAt: Date.now(), message: 'Waiting 30 s before the next Epic claim…', waitUntil: Date.now() + 30_000, waitFor: 'the next Epic claim' },
  }));
  await page.waitForTimeout(1200);
  const a = await page.locator('#status').textContent();
  await page.waitForTimeout(2200);
  const b = await page.locator('#status').textContent();
  const n = (t) => Number((t.match(/Waiting (\d+) s/) || [])[1]);
  check('The pause counts down', n(a) > n(b) && n(b) > 0 && /before the next Epic claim/.test(b), `${a.trim()} → ${b.trim()}`);

  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
  const failed = results.filter((r) => !r).length;
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 2 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
