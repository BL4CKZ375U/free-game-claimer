// Renders the store images from the real popup, with made-up games (no store artwork):
//   docs/store/screenshot-1..4.png  1280x800 (Chrome Web Store and addons.mozilla.org)
//   docs/store/promo-small.png      440x280 (Chrome Web Store small promo tile)
//   docs/store/promo-marquee.png    1400x560 (Chrome Web Store marquee, for featured listings)
//   docs/store/<language>/screenshot-1..4.jpg  the same screenshots in the other 12 languages (store-captions.json)
// Usage: npm run build && node tools/store-assets.cjs [language …]   (all languages; or only those, e.g. en de ar)
// With --video, writes only the popup's states for the promo video to a temporary folder (see tools/promo/).
// With --site, writes only the website's images, the popup without a frame: site/img/popup-*.png
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { ROOT, WORK, testBuild, launchOptions } = require('../tests/helpers.cjs');
const CAPTIONS = require('./store-captions.json');

const OUT = path.join(ROOT, 'docs', 'store');
const SITE = process.argv.includes('--site');
const VIDEO = process.argv.includes('--video');
const DAY = 86_400_000;
const now = Date.now();

// Simple generated cover art: sky, sun, two hills. The popup shows https images from the
// stores' image hosts only, so the art is served from a mocked one (nothing is fetched).
const ART = new Map();
const art = (sky1, sky2, sun) => {
  const url = `https://cdn1.epicgames.com/fgc-store-assets/${ART.size}.svg`;
  ART.set(url, `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="215" viewBox="0 0 460 215">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient></defs>
  <rect width="460" height="215" fill="url(#g)"/><circle cx="330" cy="80" r="36" fill="${sun}"/>
  <path d="M0 215 L120 110 L210 180 L300 120 L460 215 Z" fill="#0d1117" opacity=".55"/>
  <path d="M0 215 L80 160 L170 200 L260 150 L460 215 Z" fill="#0d1117" opacity=".8"/></svg>`);
  return url;
};

const g = (store, id, title, extra) => ({
  key: `${store}:${id}`, store, id, title, url: `https://example.invalid/${id}`, status: 'available', ...extra,
});
const BASE = {
  epic: [
    g('epic', 'hollow-lantern', 'Hollow Lantern', { image: art('#1d3557', '#457b9d', '#f4a261'), endDate: new Date(now + 6 * DAY).toISOString(), description: 'Explore a drowned city by lantern light.', firstSeen: now - 3600_000 }),
    g('epic', 'starfall-tactics', 'Starfall Tactics', { image: art('#2b2d42', '#8d99ae', '#edf2f4'), endDate: new Date(now + 6 * DAY).toISOString(), description: 'Turn-based skirmishes across a shattered moon.' }),
    g('epic', 'neon-drift', 'Neon Drift', { image: art('#3c1642', '#086375', '#1dd3b0'), status: 'upcoming', startDate: new Date(now + 6 * DAY).toISOString(), endDate: new Date(now + 13 * DAY).toISOString(), description: 'Arcade racing through a city that never sleeps.' }),
  ],
  steam: [g('steam', '1234', 'Pixel Orchard', { image: art('#5f0f40', '#9a031e', '#fcd581'), description: 'Cozy farming and puzzles.', reviews: { total: 812, positive: 91 } })],
  gog: [g('gog', 'giveaway:quiet_harbor', 'Quiet Harbor', { image: art('#0b3d2e', '#2d6a4f', '#d8f3dc'), endDate: new Date(now + 2 * DAY).toISOString(), description: 'A fishing village mystery told over seven tides.' })],
  indiegala: [g('indiegala', 'lantern-keeper', 'Lantern Keeper', { image: art('#3d2c8d', '#916bbf', '#ffd6a5'), description: 'A small puzzle game about keeping the lights on.' })],
  fab: [g('fab', 'stylized-forest-kit', 'Stylized Forest Kit', { image: art('#1b4332', '#52b788', '#fefae0'), endDate: new Date(now + 9 * DAY).toISOString(), description: 'Trees, rocks and foliage for Unreal Engine.' })],
};
if (SITE || VIDEO) { // the website also shows the newest stores
  BASE.itch = [g('itch', 'moss-and-machines', 'Moss & Machines', { image: art('#283618', '#606c38', '#fefae0'), endDate: new Date(now + 4 * DAY).toISOString(), description: 'Regrow a forest around a sleeping factory.' })];
  BASE.stove = [g('stove', 'paper-samurai', 'Paper Samurai', { image: art('#641220', '#e01e37', '#ffd6a5'), endDate: new Date(now + 5 * DAY).toISOString(), description: 'Fold, slash and unfold your way home.' })];
}
const claimedAt = (d) => now - d * DAY;
const claimed = {
  'gog:giveaway:quiet_harbor': { key: 'gog:giveaway:quiet_harbor', store: 'gog', title: 'Quiet Harbor', how: 'claimed', at: claimedAt(0.1), image: BASE.gog[0].image, url: 'https://example.invalid/q' },
  'indiegala:lantern-keeper': { key: 'indiegala:lantern-keeper', store: 'indiegala', title: 'Lantern Keeper', how: 'claimed', at: claimedAt(0.1), image: BASE.indiegala[0].image, url: 'https://example.invalid/l' },
  'steam:1234': { key: 'steam:1234', store: 'steam', title: 'Pixel Orchard', how: 'claimed', at: claimedAt(0.09), image: BASE.steam[0].image, url: 'https://example.invalid/p' },
  'epic:ember-road': { key: 'epic:ember-road', store: 'epic', title: 'Ember Road', how: 'claimed', at: claimedAt(8), image: art('#370617', '#d00000', '#ffba08'), url: 'https://example.invalid/e' },
  'epic:paper-moons': { key: 'epic:paper-moons', store: 'epic', title: 'Paper Moons', how: 'claimed', at: claimedAt(15), image: art('#03045e', '#0077b6', '#caf0f8'), url: 'https://example.invalid/m' },
  'fab:rocks': { key: 'fab:rocks', store: 'fab', title: 'Desert Rock Pack', how: 'claimed', at: claimedAt(16), image: art('#7f5539', '#ddb892', '#fefae0'), url: 'https://example.invalid/r' },
};
const ok = (at) => ({ status: 'ok', message: '', at });
const storeStatus = { epic: ok(now), steam: ok(now), gog: ok(now), indiegala: ok(now), fab: ok(now), ...(SITE || VIDEO ? { itch: ok(now), stove: ok(now) } : {}) };

// The promo video: a check claims one game after another. `got` is how many are claimed so far.
const videoOrder = [BASE.epic[0], BASE.epic[1], BASE.steam[0], BASE.gog[0], BASE.itch?.[0], BASE.stove?.[0]].filter(Boolean);
const older = Object.fromEntries(Object.entries(claimed).filter(([, c]) => c.at < now - 5 * DAY));
const videoStates = [
  { file: 'idle', tab: 'games', got: 0 },
  ...videoOrder.map((x, i) => ({ file: `run${i}`, tab: 'games', got: i, running: true, wait: videoOrder[i].store })),
  { file: 'done', tab: 'history', got: videoOrder.length },
];
const claimedSoFar = (n) => ({ ...older, ...Object.fromEntries(videoOrder.slice(0, n).map((x, i) => [x.key, { key: x.key, store: x.store, title: x.title, how: 'claimed', at: now - 60_000 + i * 5000, image: x.image, url: x.url }])) });

const scenes = [
  { file: 'screenshot-1.png', tab: 'games', title: 'Every free game, in one list', text: 'Giveaways from the stores you use, found for you and claimed with the logins already in your browser.' },
  { file: 'screenshot-2.png', tab: 'games', running: true, title: 'Claims them while you work', text: 'Checks on a schedule, claims one game at a time with sensible pauses, and asks for you only when a store needs a login or a security check.' },
  { file: 'screenshot-3.png', tab: 'history', title: 'Every claim, on record', text: 'A searchable history of what was claimed and when. Export it as CSV whenever you like.' },
  { file: 'screenshot-4.png', tab: 'settings', title: 'Private by design', text: 'No account, no servers, no tracking. Your logins and your library never leave your browser.' },
];

/** One language's images. `ext` is the test build, shared by all of them. */
async function render(lang, ext) {
  const own = CAPTIONS[lang]; // none for English
  // This language's game descriptions, in the order they're listed above.
  const texts = new Map(own ? ['epic', 'steam', 'gog', 'indiegala', 'fab'].flatMap((k) => BASE[k]).map((x, i) => [x.key, own.games[i]]) : []);
  const games = Object.fromEntries(Object.entries(BASE).map(([k, list]) => [k, list.map((x) => ({ ...x, description: texts.get(x.key) || x.description }))]));
  const profile = path.join(WORK, `profile-store-assets-${lang}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(profile, { ...launchOptions(ext, lang.replace('_', '-')), deviceScaleFactor: 2 });
  await ctx.route(/^https?:/, (r) => {
    const svg = ART.get(r.request().url());
    return svg ? r.fulfill({ contentType: 'image/svg+xml', body: svg }) : r.fulfill({ status: 404, body: '' });
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  for (let i = 0; i < 50; i++) {
    const { settings } = await sw.evaluate(() => chrome.storage.local.get('settings'));
    if (settings) break;
    await new Promise((r) => setTimeout(r, 200));
  }

  const shots = [];
  for (const scene of VIDEO ? videoStates : SITE ? scenes.slice(0, 2) : scenes) { // the site uses two of them
    await sw.evaluate(async ({ games, claimed, storeStatus, running, on, wait }) => {
      await chrome.alarms.clearAll();
      await chrome.alarms.create('fgc-check', { delayInMinutes: 360 });
      const { settings } = await chrome.storage.local.get('settings');
      for (const k of Object.keys(settings.stores)) settings.stores[k] = on.includes(k);
      settings.welcomeDone = true;
      settings.autoClaim = true; // the listing shows it claiming
      await chrome.storage.local.set({
        settings, games, claimed, storeStatus, attempts: {}, ignored: {}, codes: [], log: [], seen: {}, rateAsk: { never: true },
        lastRun: { at: Date.now() - 120_000, trigger: 'scheduled', claimed: 3 },
        running: running ? { startedAt: Date.now() - 200_000, message: 'Waiting…', waitUntil: Date.now() + (wait ? 9_500 : 41_500), waitStore: wait || 'epic' } : null,
      });
    }, {
      games: scene.running ? { ...games, epic: games.epic } : games,
      // During a check: the Steam/GOG/IndieGala claims just happened; Epic is pausing.
      claimed: VIDEO ? claimedSoFar(scene.got) : scene.running
        ? Object.fromEntries(Object.entries(claimed).map(([k, c]) => [k, c.at > now - DAY ? { ...c, at: now - 60_000 } : c]))
        : { ...claimed, 'epic:hollow-lantern': { key: 'epic:hollow-lantern', store: 'epic', title: 'Hollow Lantern', how: 'claimed', at: now - 3_000_000, image: games.epic[0].image } },
      storeStatus,
      running: !!scene.running,
      wait: scene.wait,
      on: Object.keys(storeStatus),
    });
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 400, height: 600 });
    await page.goto(`chrome-extension://${id}/popup/popup.html`);
    await page.waitForTimeout(600);
    await page.click(`.tabs button[data-tab="${scene.tab}"]`);
    await page.waitForTimeout(500);
    if (!SITE) await page.evaluate(() => { for (const x of ['chips', 'historySummary']) document.getElementById(x).style.display = 'none'; }); // no row of store names: it reads as keyword stuffing to the Chrome review
    const png = await page.screenshot({ type: 'png' });
    if (VIDEO) {
      fs.mkdirSync(path.join(WORK, 'promo'), { recursive: true });
      fs.writeFileSync(path.join(WORK, 'promo', `${scene.file}.png`), png);
    }
    if (SITE) {
      const file = path.join(ROOT, 'site', 'img', `popup-${scene.running ? 'claiming' : scene.tab}.png`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, png);
      console.log('wrote', path.relative(ROOT, file));
    }
    shots.push({ scene, data: png.toString('base64') });
    await page.close();
  }

  if (SITE || VIDEO) {
    if (VIDEO) fs.writeFileSync(path.join(WORK, 'promo', 'art.json'), JSON.stringify(Object.fromEntries(Object.values(games).flat().map((x) => [x.title, ART.get(x.image)]))));
    await ctx.close();
    fs.rmSync(profile, { recursive: true, force: true });
    return;
  }

  // Compose: headline on the left, the popup on the right, on the extension's dark theme.
  const iconData = fs.readFileSync(path.join(ROOT, 'src', 'icons', 'icon-128.png')).toString('base64');
  const badge = fs.readFileSync(path.join(ROOT, 'docs', 'brand', 'badge.webp')).toString('base64');
  // Composed at exactly 1280x800 / 440x280 (the stores' sizes): a 1x browser.
  const plain = await chromium.launch({ channel: 'chromium' });
  const canvas = await (await plain.newContext({ deviceScaleFactor: 1 })).newPage();
  const font = `font-family: Inter, 'Segoe UI', system-ui, -apple-system, sans-serif;`;
  const breaks = { ko: 'keep-all', ja: 'auto-phrase' }[lang] || 'normal'; // no line breaks inside a word
  const dir = lang === 'en' ? OUT : path.join(OUT, lang);
  fs.mkdirSync(dir, { recursive: true });
  for (const [i, { scene, data }] of shots.entries()) {
    const [title, text] = own ? own.scenes[i] : [scene.title, scene.text];
    await canvas.setViewportSize({ width: 1280, height: 800 });
    await canvas.setContent(`<!doctype html><html lang="${lang.replace('_', '-')}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><body style="margin:0;width:1280px;height:800px;overflow:hidden;${font}
      background: radial-gradient(1200px 700px at 80% 30%, #35178f 0%, #0d0b18 62%); color:#e8edf2; display:flex; align-items:center;">
      <div style="flex:0 0 560px;padding-inline:90px 40px;">
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:34px;">
          <img src="data:image/png;base64,${iconData}" style="width:60px;height:60px">
          <span style="font-size:22px;font-weight:650;letter-spacing:.2px">Loot Magpie</span></div>
        <div id="title" style="font-size:46px;font-weight:750;line-height:1.14;margin-bottom:22px;text-wrap:balance;word-break:${breaks}">${title}</div>
        <div id="text" style="font-size:21px;line-height:1.5;color:#aab6c3;word-break:${breaks}">${text}</div>
      </div>
      <div style="flex:1;display:flex;justify-content:center;">
        <img src="data:image/png;base64,${data}" style="width:400px;height:600px;border-radius:16px;box-shadow:0 30px 80px rgba(0,0,0,.6), 0 0 0 1px #253041;">
      </div></body></html>`);
    const wide = await canvas.evaluate(() => ['title', 'text'].filter((x) => { const e = document.getElementById(x); return e.scrollWidth > e.clientWidth; }));
    if (wide.length) throw new Error(`${lang} ${scene.file}: ${wide} is too wide`);
    const file = path.join(dir, own ? scene.file.replace('.png', '.jpg') : scene.file);
    await canvas.screenshot({ path: file, ...(own ? { type: 'jpeg', quality: 93 } : {}) });
    console.log('wrote', path.relative(ROOT, file));
  }
  if (own) { // the promo tiles are the same for every language
    await plain.close();
    await ctx.close();
    fs.rmSync(profile, { recursive: true, force: true });
    return;
  }

  await canvas.setViewportSize({ width: 440, height: 280 });
  await canvas.setContent(`<!doctype html><html><body style="margin:0;width:440px;height:280px;overflow:hidden;${font}
    background: radial-gradient(500px 300px at 70% 20%, #4a1fc4 0%, #0d0b18 78%); color:#e8edf2; display:flex; align-items:center; justify-content:center; gap:22px;">
    <img src="data:image/webp;base64,${badge}" style="width:208px;height:208px">
    <div style="width:164px;font-size:27px;font-weight:750;line-height:1.15">Free games, claimed for you.</div></body></html>`);
  await canvas.screenshot({ path: path.join(OUT, 'promo-small.png') });
  console.log('wrote', path.join('docs', 'store', 'promo-small.png'));

  // Marquee (Chrome Web Store, 1400x560): shown when the listing is featured.
  const listShot = shots.find((x) => x.scene.file === 'screenshot-1.png');
  await canvas.setViewportSize({ width: 1400, height: 560 });
  await canvas.setContent(`<!doctype html><html><body style="margin:0;width:1400px;height:560px;overflow:hidden;${font}
    background: radial-gradient(1100px 560px at 78% 20%, #4a1fc4 0%, #0d0b18 66%); color:#e8edf2; display:flex; align-items:center;">
    <div style="width:760px;padding:0 40px 0 110px;">
      <img src="data:image/webp;base64,${badge}" style="display:block;width:216px;height:216px;margin:0 0 24px">
      <div style="font-size:54px;font-weight:750;line-height:1.1;margin-bottom:22px">Free games, claimed for you.</div>
      <div style="font-size:24px;line-height:1.45;color:#aab6c3">Finds this week's giveaways and adds them to your own accounts. No servers, no tracking.</div>
    </div>
    <div style="flex:1;display:flex;justify-content:center;align-items:flex-start;height:560px;padding-top:60px;box-sizing:border-box;">
      <div style="width:400px;height:600px;border-radius:16px;box-shadow:0 30px 80px rgba(0,0,0,.6), 0 0 0 1px #253041;background:url(data:image/png;base64,${listShot.data}) 0 0 / 400px 600px no-repeat;"></div>
    </div></body></html>`);
  await canvas.screenshot({ path: path.join(OUT, 'promo-marquee.png') });
  console.log('wrote', path.join('docs', 'store', 'promo-marquee.png'));

  await plain.close();
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
}

(async () => {
  const asked = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const langs = SITE || VIDEO ? ['en'] : asked.length ? asked : ['en', ...Object.keys(CAPTIONS)];
  const unknown = langs.filter((l) => l !== 'en' && !CAPTIONS[l]);
  if (unknown.length) throw new Error(`no captions for ${unknown}: see tools/store-captions.json`);
  fs.mkdirSync(OUT, { recursive: true });
  const ext = testBuild('ext-store-assets');
  await Promise.all(Array.from({ length: 4 }, async () => { while (langs.length) await render(langs.shift(), ext); }));
})().catch((e) => { console.error(e); process.exit(1); });
