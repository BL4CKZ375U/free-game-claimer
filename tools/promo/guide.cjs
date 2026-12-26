// Renders the guide video ("How to use Loot Magpie") and the website's clip for each step.
// Usage: npm run build && node tools/promo/guide.cjs [out folder] [--preview] [--site]
//   --preview   only a sheet of stills, to check the scenes     --reuse   keep the last capture
//   --site      also copies the website's files to site/video/guide/
// Writes guide.mp4 (1920x1080, for YouTube), guide-web.mp4 (1280x720) and <step>.mp4 + .jpg
// (the browser window only, silent). Needs Google Chrome (see encode.cjs).
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ROOT, WORK } = require('../../tests/helpers.cjs');
const { encode, FPS, ORIGIN } = require('./encode.cjs');
const { capture } = require('./guide-capture.cjs');
const { ART, BASE, NEWEST } = require('../sample-games.cjs');

const args = process.argv.slice(2);
const has = (f) => args.includes(`--${f}`);
const OUT = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(WORK, 'guide', 'out'));
const DIR = path.join(WORK, 'guide');
const CROP = [630, 40, 1240, 1000]; // the browser window
const url = (file, type) => `data:image/${type};base64,${fs.readFileSync(path.join(ROOT, file)).toString('base64')}`;

async function openScene(browser, GUIDE) {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.addInitScript((g) => { window.GUIDE = g; }, GUIDE);
  await page.route(`${ORIGIN}**`, (r) => {
    const shot = r.request().url().match(/shots\/(\d+\.png)$/)?.[1];
    return shot ? r.fulfill({ contentType: 'image/png', body: fs.readFileSync(path.join(DIR, 'shots', shot)) })
      : r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, 'guide.html'), 'utf8') });
  });
  await page.goto(ORIGIN);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  return page;
}
const still = async (page, t, options) => { await page.evaluate(async (x) => { await window.ready(x); window.seek(x); }, t); return page.screenshot({ type: 'jpeg', ...options }); };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  if (!has('reuse')) await capture();
  const tl = JSON.parse(fs.readFileSync(path.join(DIR, 'timeline.json'), 'utf8'));
  const GUIDE = {
    tl,
    img: { icon: url('src/icons/icon-128.png', 'png'), badge: url('docs/brand/badge.webp', 'webp'), shot1: url('docs/store/screenshot-1.png', 'png'), shot2: url('docs/store/screenshot-2.png', 'png') },
    art: Object.values({ ...BASE, ...NEWEST }).flat().map((x) => [x.title, ART.get(x.image)]),
  };
  const browser = await chromium.launch({ channel: 'chromium' });
  if (has('preview')) {
    const page = await openScene(browser, GUIDE);
    const times = [];
    for (let i = 0; i < 40; i++) times.push(1 + (i * (tl.dur - 2)) / 39);
    const shots = [];
    for (const t of times) shots.push((await still(page, t, { quality: 80 })).toString('base64'));
    const sheet = await browser.newPage({ viewport: { width: 2560, height: 200 } });
    for (const half of [0, 1]) {
      await sheet.setContent(`<body style="margin:0;background:#555">${shots.slice(half * 20, half * 20 + 20).map((s, i) => `<span style="position:relative;display:inline-block;margin:2px"><img width="634" src="data:image/jpeg;base64,${s}"><b style="position:absolute;left:0;top:0;background:#000;color:#fff">${times[half * 20 + i].toFixed(1)}</b></span>`).join('')}`);
      await sheet.screenshot({ path: path.join(OUT, `guide-sheet${half}.png`), fullPage: true });
    }
    await browser.close();
    return;
  }

  const frames = path.join(OUT, 'guide-frames');
  fs.rmSync(frames, { recursive: true, force: true });
  fs.mkdirSync(frames, { recursive: true });
  const total = Math.round(tl.dur * FPS);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))) }, async () => {
    const page = await openScene(browser, GUIDE);
    while (next < total) { const n = next++; await still(page, n / FPS, { quality: 94, path: path.join(frames, `${n}.jpg`) }); }
  }));
  await browser.close();

  const save = async (name, options) => { const b = await encode(frames, options.total, options); fs.writeFileSync(path.join(OUT, name), b); return `${name} ${(b.length / 1e6).toFixed(1)} MB`; };
  const sound = { duration: total / FPS, events: tl.sounds, calm: true };
  const made = await Promise.all([
    save('guide.mp4', { total, width: 1920, height: 1080, bitrate: 4_000_000, sound }),
    save('guide-web.mp4', { total, width: 1280, height: 720, bitrate: 900_000, sound }),
  ]);
  const clips = tl.chapters.map((c, i) => ({ id: c.id, first: Math.ceil(c.t * FPS), last: Math.floor((tl.chapters[i + 1]?.t ?? tl.end) * FPS) }));
  for (let i = 0; i < clips.length; i += 4) {
    made.push(...await Promise.all(clips.slice(i, i + 4).map((c) => save(`${c.id}.mp4`, { first: c.first, total: c.last - c.first, crop: CROP, width: 992, height: 800, bitrate: 500_000 }))));
  }
  // Each clip's picture: a moment from its middle.
  const b2 = await chromium.launch({ channel: 'chromium' });
  const page = await openScene(b2, GUIDE);
  const POSTER = { install: 0.45, login: 0.7, stores: 0.55, check: 0.55, claim: 0.6, help: 0.2, custom: 0.6, record: 0.2 };
  for (const c of clips) await still(page, (c.first + (c.last - c.first) * POSTER[c.id]) / FPS, { quality: 80, path: path.join(OUT, `${c.id}.jpg`), clip: { x: CROP[0], y: CROP[1], width: CROP[2], height: CROP[3] } });
  await still(page, 2, { quality: 85, path: path.join(OUT, 'guide.jpg') });
  await b2.close();
  if (has('site')) {
    const to = path.join(ROOT, 'site', 'video', 'guide');
    fs.mkdirSync(to, { recursive: true });
    for (const f of ['guide-web.mp4', 'guide.jpg', ...clips.flatMap((c) => [`${c.id}.mp4`, `${c.id}.jpg`])]) fs.copyFileSync(path.join(OUT, f), path.join(to, f));
  }
  console.log(`wrote ${OUT}: ${made.join(', ')}`);
})().catch((e) => { console.error(e); process.exit(1); });
