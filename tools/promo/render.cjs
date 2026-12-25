// Renders the promo video and the website's popup loop from scene.html.
// Usage: npm run build && node tools/store-assets.cjs --video && node tools/promo/render.cjs [out folder]
//   --preview   only a sheet of still frames (promo-sheet.png, loop-sheet.png), to check the scenes
// Writes loot-magpie.mp4 (1920x1080 with sound, for YouTube), loot-magpie-web.mp4 (the same in
// 1280x720), popup-loop.mp4 (800x1200, silent), poster.jpg and frames/ (readme_animation.py
// makes the README's animation from them). With --site, also copies the website's files to site/video/.
// Needs Google Chrome installed: it encodes the H.264 video and AAC sound, so no ffmpeg.
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ROOT, WORK } = require('../../tests/helpers.cjs');
const { mp4 } = require('./mp4.cjs');
const { soundtrack } = require('./sound.cjs');

const args = process.argv.slice(2);
const PREVIEW = args.includes('--preview');
const SITE = args.includes('--site');
const OUT = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(WORK, 'promo', 'out'));
const FPS = 30;
const ORIGIN = 'https://promo.invalid/';
const src = path.join(WORK, 'promo');
const dataUrl = (file, type) => `data:image/${type};base64,${fs.readFileSync(file).toString('base64')}`;
const PROMO = {
  art: JSON.parse(fs.readFileSync(path.join(src, 'art.json'), 'utf8')),
  img: {
    badge: dataUrl(path.join(ROOT, 'docs', 'brand', 'badge.webp'), 'webp'),
    ...Object.fromEntries(['idle', 'run0', 'run1', 'run2', 'run3', 'run4', 'run5', 'done'].map((n) => [n, dataUrl(path.join(src, `${n}.png`), 'png')])),
  },
};

async function openScene(browser, loop) {
  const ctx = await browser.newContext({ viewport: loop ? { width: 800, height: 1200 } : { width: 1920, height: 1080 } });
  await ctx.addInitScript((p) => { window.PROMO = p; }, PROMO);
  await ctx.route(`${ORIGIN}**`, (r) => r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, 'scene.html'), 'utf8') }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.goto(ORIGIN + (loop ? '?loop' : ''));
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  return page;
}

async function preview(browser, loop, times) {
  const page = await openScene(browser, loop);
  const w = loop ? 300 : 640;
  const shots = [];
  for (const t of times) {
    await page.evaluate((x) => window.seek(x), t);
    shots.push((await page.screenshot({ type: 'jpeg', quality: 85 })).toString('base64'));
  }
  const sheet = await browser.newPage({ viewport: { width: loop ? 1230 : 1940, height: 200 } });
  await sheet.setContent(`<body style="margin:8px;background:#555;font:14px sans-serif;color:#fff">${shots.map((s, i) => `<span style="position:relative"><img width="${w}" src="data:image/jpeg;base64,${s}"><b style="position:absolute;left:6px;top:-14px;background:#000">${times[i]}</b></span> `).join('')}`);
  await sheet.screenshot({ path: path.join(OUT, `${loop ? 'loop' : 'promo'}-sheet.png`), fullPage: true });
}

/** Every frame as a JPEG file, drawn by several pages at once. */
async function frames(browser, loop, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const workers = Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2)));
  let next = 0;
  let total = Infinity;
  let events = [];
  await Promise.all(Array.from({ length: workers }, async () => {
    const page = await openScene(browser, loop);
    const info = await page.evaluate(() => ({ d: window.DURATION, e: window.EVENTS }));
    total = Math.round(info.d * FPS);
    events = info.e;
    while (next < total) {
      const n = next++;
      await page.evaluate((x) => window.seek(x), n / FPS);
      await page.screenshot({ type: 'jpeg', quality: 96, path: path.join(dir, `${n}.jpg`) });
    }
  }));
  return { total, events };
}

async function encode(dir, total, { width, height, bitrate, sound }) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.route(`${ORIGIN}**`, (r) => {
    const n = r.request().url().match(/(\d+)\.jpg$/)?.[1];
    return n ? r.fulfill({ contentType: 'image/jpeg', body: fs.readFileSync(path.join(dir, `${n}.jpg`)) }) : r.fulfill({ contentType: 'text/html', body: '' });
  });
  await page.goto(ORIGIN);
  const video = await page.evaluate(async ({ total, width, height, bitrate, FPS }) => {
    const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
    const samples = [];
    let config;
    let failed;
    const enc = new VideoEncoder({
      output: (c, meta) => {
        if (meta?.decoderConfig?.description) config = b64(new Uint8Array(meta.decoderConfig.description));
        const u = new Uint8Array(c.byteLength); c.copyTo(u); samples.push({ data: b64(u), key: c.type === 'key' });
      },
      error: (e) => { failed = e; },
    });
    enc.configure({ codec: 'avc1.640028', bitrateMode: 'variable', width, height, bitrate, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } });
    for (let n = 0; n < total; n++) {
      const bmp = await createImageBitmap(await (await fetch(`/${n}.jpg`)).blob(), { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
      const f = new VideoFrame(bmp, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(f, { keyFrame: n % (FPS * 2) === 0 });
      f.close(); bmp.close();
      while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
      if (failed) throw failed;
    }
    await enc.flush();
    return { samples, config };
  }, { total, width, height, bitrate, FPS });
  const audio = sound ? await page.evaluate(soundtrack, sound) : null;
  await browser.close();
  return mp4({ width, height, fps: FPS, video, audio });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium' });
  if (PREVIEW) {
    await Promise.all([
      preview(browser, false, [0.6, 1.4, 2.6, 4.9, 6.2, 6.6, 6.9, 8.2, 9.7, 11.2, 12.15, 13.5, 15.3, 17.1, 17.8, 18.6, 20.9, 22, 24]),
      preview(browser, true, [0, 1.2, 1.75, 2.3, 4, 5.6, 7, 8.8]),
    ]);
    await browser.close();
    return;
  }
  const promoDir = path.join(OUT, 'frames');
  const loopDir = path.join(OUT, 'frames-loop');
  const promo = await frames(browser, false, promoDir);
  const loop = await frames(browser, true, loopDir);
  await browser.close();
  fs.copyFileSync(path.join(promoDir, `${Math.round(9 * FPS)}.jpg`), path.join(OUT, 'poster.jpg'));
  const sound = { duration: promo.total / FPS, events: promo.events };
  const [a, b, web] = await Promise.all([
    encode(promoDir, promo.total, { width: 1920, height: 1080, bitrate: 5_000_000, sound }),
    encode(loopDir, loop.total, { width: 800, height: 1200, bitrate: 1_800_000 }),
    encode(promoDir, promo.total, { width: 1280, height: 720, bitrate: 1_300_000, sound }),
  ]);
  fs.writeFileSync(path.join(OUT, 'loot-magpie.mp4'), a);
  fs.writeFileSync(path.join(OUT, 'popup-loop.mp4'), b);
  fs.writeFileSync(path.join(OUT, 'loot-magpie-web.mp4'), web);
  if (SITE) {
    const to = path.join(ROOT, 'site', 'video');
    fs.mkdirSync(to, { recursive: true });
    for (const f of ['loot-magpie-web.mp4', 'popup-loop.mp4', 'poster.jpg']) fs.copyFileSync(path.join(OUT, f), path.join(to, f));
  }
  console.log(`wrote ${OUT}: loot-magpie.mp4 ${(a.length / 1e6).toFixed(1)} MB, loot-magpie-web.mp4 ${(web.length / 1e6).toFixed(1)} MB, popup-loop.mp4 ${(b.length / 1e6).toFixed(1)} MB`);
})().catch((e) => { console.error(e); process.exit(1); });
