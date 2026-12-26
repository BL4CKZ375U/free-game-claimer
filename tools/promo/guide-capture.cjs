// Clicks through the real popup and writes the guide video's timeline: what the popup looks
// like, where the mouse goes and what the captions say, second by second.
// guide.html draws it. Writes <WORK>/guide/timeline.json and shots/*.png. Used by guide.cjs.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { WORK, testBuild, launchOptions } = require('../../tests/helpers.cjs');
const { ART, BASE, NEWEST, DAY } = require('../sample-games.cjs');

const DIR = path.join(WORK, 'guide');
const games = { ...BASE, ...NEWEST };
const NEW_SITES = ['gog.com', 'indiegala.com', 'itch.io'];

async function capture() {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIR, 'shots'), { recursive: true });
  const ext = testBuild('ext-guide');
  const profile = path.join(WORK, 'profile-guide');
  fs.rmSync(profile, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(profile, { ...launchOptions(ext), viewport: { width: 390, height: 600 }, deviceScaleFactor: 2 });
  await ctx.route(/^https?:/, (r) => {
    const svg = ART.get(r.request().url());
    return svg ? r.fulfill({ contentType: 'image/svg+xml', body: svg }) : r.fulfill({ status: 404, body: '' });
  });
  // The popup is real, but nothing behind it runs: each step's data is set below.
  await ctx.addInitScript(() => {
    if (location.protocol !== 'chrome-extension:') return;
    const refused = () => JSON.parse(localStorage.refused || '[]');
    for (const api of new Set([globalThis.chrome, globalThis.browser].filter(Boolean))) {
      api.permissions.contains = async ({ origins }) => !origins.some((o) => refused().some((x) => o.includes(x)));
      api.permissions.request = async () => { localStorage.refused = '[]'; return true; };
      api.runtime.sendMessage = async (m) => {
        if (m.type === 'fgc:saveSettings') await api.storage.local.set({ settings: m.settings });
        if (m.type === 'fgc:autoClaimAnswer') {
          const { settings } = await api.storage.local.get('settings');
          await api.storage.local.set({ settings: { ...settings, autoClaim: m.answer === 'on' }, autoClaimAsk: {} });
        }
        return { ok: true };
      };
    }
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  await sw.evaluate(async () => {
    while (!(await chrome.storage.local.get('settings')).settings) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 300));
    await chrome.storage.local.set({ rateAsk: { never: true } });
    await chrome.alarms.clearAll();
    await chrome.alarms.create('fgc-check', { delayInMinutes: 360 });
  });
  const url = `chrome-extension://${new URL(sw.url()).host}/popup/popup.html`;

  /* ---- the timeline ---- */
  let t = 0;
  const tl = { popup: [], cursor: [{ t: 0, x: 1100, y: 700 }], clicks: [], marks: [], captions: [], chapters: [], page: [], prompt: [], icon: [], badge: [], notes: [], tab2: [], check: [], sounds: [] };
  let page;
  let n = 0;
  const hold = (s) => { t += s; };
  const cap = (text) => tl.captions.push({ t, text });
  const chapter = (id, title) => { tl.chapters.push({ t, id, title }); };
  const at = (track, v) => tl[track].push({ t, v });
  const shot = async () => {
    const file = `${n++}.png`;
    fs.writeFileSync(path.join(DIR, 'shots', file), await page.screenshot());
    // A short popup's window is shorter too.
    tl.popup.push({ t, v: file, h: await page.evaluate(() => Math.min(600, document.body.getBoundingClientRect().height)) });
  };
  const move = (to, d = 0.75) => { tl.cursor.push({ ...tl.cursor.at(-1), t }); t += d; tl.cursor.push({ t, ...to }); };
  const press = () => { t += 0.12; tl.clicks.push({ t, ...tl.cursor.at(-1), }); tl.sounds.push(['click', t]); t += 0.1; };
  /** A click on something the scene draws (the browser window). */
  const clickScene = (sel) => { move({ sel }); press(); };
  const boxOf = async (sel) => { const b = await page.locator(sel).first().boundingBox(); if (!b) throw new Error(`not visible: ${sel}`); if (b.y < 0 || b.y + b.height > 602) throw new Error(`off screen: ${sel} at ${b.y}`); return b; };
  const set = async (data) => { await sw.evaluate((d) => chrome.storage.local.set(d), data); await page?.waitForTimeout(260); };
  const settings = async (change) => set({ settings: { ...(await sw.evaluate(() => chrome.storage.local.get('settings'))).settings, ...change } });
  const open = async () => {
    clickScene('#ext');
    page = await ctx.newPage();
    await page.goto(url);
    await page.waitForTimeout(700);
    await shot();
    hold(0.4);
  };
  const close = async () => { await page.close(); page = null; at('popup', null); };
  const click = async (sel, after = 0.4) => {
    const b = await boxOf(sel);
    move({ px: b.x + b.width / 2, py: b.y + b.height / 2 });
    press();
    await page.locator(sel).first().click();
    await page.waitForTimeout(300);
    await shot();
    hold(after);
  };
  /** A gold frame around part of the popup. */
  const mark = async (sel, s, last = sel) => {
    const a = await boxOf(sel); const b = await boxOf(last);
    tl.marks.push({ a: t, b: t + s, x: a.x, y: a.y, w: a.width, h: b.y + b.height - a.y });
    hold(s);
  };
  /** Scrolls so that the element is `top` px below the top of the popup. */
  const scroll = async (sel, top = 130) => {
    const info = await page.locator(sel).first().evaluate((e, top) => {
      let p = e.parentElement;
      while (p && !(p.scrollHeight > p.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
      p = p || document.scrollingElement;
      p.dataset.scroller = '1';
      return { from: p.scrollTop, to: Math.max(0, Math.min(p.scrollHeight - p.clientHeight, p.scrollTop + e.getBoundingClientRect().top - top)) };
    }, top);
    const N = 20;
    for (let i = 1; i <= N; i++) {
      const x = i / N; const k = x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
      await page.evaluate((y) => { document.querySelector('[data-scroller]').scrollTop = y; }, info.from + (info.to - info.from) * k);
      await shot();
      t += 1 / 30;
    }
    hold(0.25);
  };
  const store = (name) => `#settingsRoot .store-block:has(> label.row:has-text("${name}"))`;
  const toggleIn = (name) => `${store(name)} > label.row input.switch`;
  const claim = (x, ago = 60_000) => [x.key, { key: x.key, store: x.store, title: x.title, how: 'claimed', at: Date.now() - ago, image: x.image, url: x.url }];

  /* ---- 0. title ---- */
  at('page', 'store');
  hold(3.4);

  /* ---- 1. install ---- */
  chapter('install', 'Install it');
  cap('Add it from your browser\'s store. It\'s free.');
  hold(0.9);
  clickScene('#add'); at('prompt', 'add'); hold(0.5);
  cap('It asks for Epic and Steam only. You allow other stores one by one.');
  hold(2.2);
  clickScene('#promptYes'); at('prompt', null); at('icon', true); tl.sounds.push(['ding', t]); hold(0.3);
  cap('Pin the magpie, so it\'s always one click away.');
  move({ sel: '#ext' }); hold(1.7);

  /* ---- 2. log in ---- */
  chapter('login', 'Log in to your stores');
  at('page', 'login');
  cap('Log in as you always do, in the same browser.');
  hold(1.4);
  clickScene('#signin'); at('page', 'account'); tl.sounds.push(['ding', t]); hold(0.6);
  cap('It uses the login your browser already has. It never sees your password.');
  hold(2.9);

  /* ---- 3. stores ---- */
  chapter('stores', 'Switch on your stores');
  at('page', 'blank');
  cap('Open the magpie. A short welcome tells you how to start.');
  await open(); hold(1.7);
  await click('#banners .banner.info button', 0.2);
  await click('.tabs button[data-tab="settings"]', 0.3);
  cap('In Settings, switch on every store you use.');
  await scroll(store('Epic Games'), 150); hold(0.5);
  await scroll(store('GOG'), 170);
  await page.evaluate((x) => { localStorage.refused = JSON.stringify(x); }, NEW_SITES);
  await click(toggleIn('GOG'), 0.15);
  await click(toggleIn('IndieGala'), 0.15);
  await scroll(store('itch.io'), 330);
  await click(toggleIn('itch.io'), 0.4);
  cap('Then click "Allow all" once. It gets access to those stores and nothing else.');
  await mark('#banners .banner', 1.5);
  { const b = await boxOf('#banners .banner button'); move({ px: b.x + b.width / 2, py: b.y + b.height / 2 }); press(); }
  await page.evaluate(() => { localStorage.refused = '[]'; });
  await close(); at('prompt', 'allow'); hold(1.5);
  clickScene('#promptYes'); at('prompt', null); tl.sounds.push(['ding', t]); hold(0.7);

  /* ---- 4. first check ---- */
  chapter('check', 'Run the first check');
  cap('Click "Check now" to look for free games.');
  await open();
  await click('#runBtn', 0);
  await set({ running: { startedAt: Date.now(), message: 'Checking Epic Games…' } }); await shot(); hold(0.8);
  await set({ running: { startedAt: Date.now(), message: 'Checking GOG…' }, games: { epic: games.epic } }); await shot(); hold(0.7);
  const found = { epic: games.epic, gog: games.gog, indiegala: games.indiegala, itch: games.itch };
  const okNow = Object.fromEntries(['epic', 'gog', 'indiegala', 'itch'].map((k) => [k, { status: 'ok', message: '', at: Date.now() }]));
  await set({ running: null, games: found, storeStatus: okNow, lastRun: { at: Date.now(), trigger: 'manual', claimed: 0 }, autoClaimAsk: { pending: true } });
  await shot(); at('badge', '5'); tl.sounds.push(['ding', t]);
  cap('The first check only lists what\'s free. Nothing is claimed yet.');
  hold(2.6);
  cap('Now you choose: let it claim every free game for you…');
  await mark('.ask', 2.4);
  cap('…or press "Claim now" on the ones you want.');
  await scroll('.game .row-actions button.mini', 330);
  await mark('.game .row-actions button.mini', 2);
  await scroll('.ask', 110);
  await click('.ask .run', 0.9);

  /* ---- 5. claiming ---- */
  chapter('claim', 'Watch it claim');
  cap('It claims one game at a time, in a background tab.');
  const order = [games.epic[0], games.epic[1], games.gog[0], games.indiegala[0], games.itch[0]];
  const started = Date.now() - 120_000;
  await page.close(); page = await ctx.newPage(); await page.goto(url); await page.waitForTimeout(600); // the note "claiming is on" goes when the popup is opened again
  for (const [i, x] of order.entries()) {
    const claimed = Object.fromEntries(order.slice(0, i).map((y) => claim(y)));
    at('tab2', null);
    if (i) {
      if (i === 1) cap('It pauses between claims, so stores aren\'t flooded.');
      if (i === 3) cap('It never pays. A checkout that shows a price is refused.');
      await set({ claimed, running: { startedAt: started, message: 'Waiting…', waitUntil: Date.now() + 9_600, waitStore: x.store } }); await shot(); tl.sounds.push(['ding', t]); at('badge', String(order.length - i)); hold(0.85);
    }
    await set({ claimed, running: { startedAt: started, message: `Claiming ${x.title}…` } }); await shot(); at('tab2', x.title); hold(1.15);
  }
  at('tab2', null);
  const all = Object.fromEntries(order.map((y) => claim(y)));
  await set({ claimed: all, running: null, lastRun: { at: Date.now(), trigger: 'manual', claimed: 5 } }); await shot(); at('badge', '');
  tl.sounds.push(['ding', t]);
  tl.notes.push({ a: t + 0.2, b: t + 4, title: 'Claimed 5 free games', text: order.map((x) => x.title).join(', ') });
  cap('Done. Where a store lets it, it also checks that the game really is in your library.');
  hold(4.1);
  await close();

  /* ---- 6. when it needs you ---- */
  chapter('help', 'When it needs you');
  at('page', 'check'); at('check', 'open'); tl.sounds.push(['pop', t]);
  tl.notes.push({ a: t + 0.2, b: t + 4.4, title: 'Security check needed', text: 'Please complete the security check in the opened tab. The claim continues after that.' });
  cap('Some stores show a security check. The tab comes to the front and says what to do.');
  hold(3.3);
  cap('Only you can solve it. The claim then carries on by itself.');
  clickScene('#human'); at('check', 'done'); tl.sounds.push(['ding', t]); hold(2);
  at('page', 'blank');
  const two = { ...found, gog: [{ ...games.gog[0], key: 'gog:new', id: 'new', title: 'Copper Skies', image: games.fab[0].image, description: 'Fly a mail route between floating islands.' }] };
  await set({ games: two, storeStatus: { ...okNow, gog: { status: 'notLoggedIn', message: '', at: Date.now() } }, attempts: {} });
  at('badge', '!');
  cap('Logged out of a store? The magpie shows an exclamation mark.');
  await open(); hold(0.7);
  cap('Log in, then press "I\'ve logged in, continue".');
  await mark('#banners .banner', 2.6);
  await set({ storeStatus: okNow }); at('badge', '');

  /* ---- 7. settings ---- */
  chapter('custom', 'Make it yours');
  cap('Check every few hours, once a day, once a week, or only when you click.');
  await shot();
  await click('.tabs button[data-tab="settings"]', 0.3);
  await scroll('#settingsRoot h2', 120);
  await mark('label.row:has(#interval)', 1.2);
  await page.selectOption('#interval', 'daily'); await page.waitForTimeout(300); await shot(); tl.sounds.push(['click', t]);
  await mark('label.row:has(#interval)', 1.7, 'label.row:has(#interval) + label.row');
  cap('Turn automatic claiming off or on whenever you like, and pick your notifications.');
  await mark('#settingsRoot .group-box >> nth=0', 1.6);
  await scroll('#settingsRoot h2 >> nth=1', 130);
  await mark('#settingsRoot .group-box >> nth=1', 1.6);
  cap('Every store has its own options under its switch.');
  await scroll(store('Epic Games'), 130);
  await mark(`${store('Epic Games')} .sub-options`, 2.2);
  cap('Steam is off at first: its rules ban automation, so it warns you before you decide.');
  await scroll(store('Steam'), 150);
  await click(toggleIn('Steam'), 3);
  await click('dialog.risk button:has-text("Allow anyway")', 0.3);
  await settings({ steamMinPositive: 70 });
  await page.close(); page = await ctx.newPage(); await page.goto(url); await page.waitForTimeout(600); await page.click('.tabs button[data-tab="settings"]');
  await page.waitForTimeout(200);
  await page.locator(store('Steam')).first().evaluate((e) => { let p = e.parentElement; while (p && !(p.scrollHeight > p.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; p = p || document.scrollingElement; p.scrollTop += e.getBoundingClientRect().top - 150; });
  await shot();
  cap('Its filters skip badly reviewed games, adult content or generative AI.');
  await mark(`${store('Steam')} .sub-options`, 3);
  cap('"Other stores" adds a list of giveaways elsewhere. Those you claim yourself.');
  await scroll(store('Other stores'), 170);
  await click(toggleIn('Other stores'), 0.2);
  await scroll(store('Other stores'), 130); hold(1.7);
  cap('Don\'t want a game? Press "Ignore", and it\'s never claimed.');
  await click('.tabs button[data-tab="games"]', 0.4);
  await scroll('.game:has-text("Copper Skies")', 200);
  await click('.game:has-text("Copper Skies") button:has-text("Ignore")', 0);
  await set({ ignored: { 'gog:new': Date.now() } }); await shot(); hold(1.5);
  await close();

  /* ---- 8. record ---- */
  chapter('record', 'Codes, history and help');
  await set({
    codes: [{ code: 'MAGP-1E5H-0W0N', title: 'Clockwork Tide', destination: 'gog', destinationName: 'GOG', url: 'https://www.gog.com/redeem' }],
    claimed: { ...all, ...Object.fromEntries([claim(games.steam[0], 9 * DAY), claim({ ...games.fab[0], key: 'fab:old' }, 16 * DAY), claim({ ...games.stove[0], key: 'stove:old' }, 32 * DAY)]) },
    log: ['Check finished: 5 claimed', 'Moss & Machines: claimed', 'Lantern Keeper: claimed', 'Quiet Harbor: claimed, checked in your library'].map((msg, i) => ({ at: Date.now() - i * 45_000, level: 'info', msg })),
  });
  cap('Some Prime Gaming offers give you a code. It\'s kept here until you use it.');
  await open();
  await mark('.codes', 2.6);
  cap('Every claim is recorded. Search it, or export it as a spreadsheet.');
  await click('.tabs button[data-tab="history"]', 0.6);
  await click('#historySearch', 0.1);
  for (const c of 'lantern') { await page.keyboard.type(c); await page.waitForTimeout(60); await shot(); t += 0.1; }
  hold(1.1);
  await page.fill('#historySearch', ''); await page.waitForTimeout(150); await shot();
  await mark('#exportBtn', 1.3);
  cap('Something wrong? The activity log says why, and "Report a problem" copies a report.');
  await scroll('details.log summary', 330);
  await click('details.log summary', 0.1);
  await scroll('details.log summary', 200);
  await mark('details.log .toolbar', 2.6);
  await close(); hold(0.2);

  tl.end = t; // the end card
  hold(5.2);
  tl.dur = Math.ceil(t * 30) / 30;
  fs.writeFileSync(path.join(DIR, 'timeline.json'), JSON.stringify(tl));
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
  console.log(`captured ${n} popup states, ${tl.dur.toFixed(1)} s, ${tl.chapters.map((c) => `${c.id} ${c.t.toFixed(1)}`).join(', ')}`);
  return DIR;
}
module.exports = { capture };
if (require.main === module) capture().catch((e) => { console.error(e); process.exit(1); });
