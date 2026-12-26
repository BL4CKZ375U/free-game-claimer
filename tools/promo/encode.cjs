// Encodes a folder of frames (0.jpg, 1.jpg, …) as an MP4, in the installed Google Chrome.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { mp4 } = require('./mp4.cjs');
const { soundtrack } = require('./sound.cjs');

const FPS = 30;
const ORIGIN = 'https://promo.invalid/';

/**
 * `first` and `total`: which frames. `crop`: [x, y, width, height] of the frame to use.
 * `sound`: { duration, events, calm } for the soundtrack, or nothing for a silent video.
 */
async function encode(dir, total, { width, height, bitrate, sound, first = 0, crop }) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.route(`${ORIGIN}**`, (r) => {
    const n = r.request().url().match(/(\d+)\.jpg$/)?.[1];
    return n ? r.fulfill({ contentType: 'image/jpeg', body: fs.readFileSync(path.join(dir, `${n}.jpg`)) }) : r.fulfill({ contentType: 'text/html', body: '' });
  });
  await page.goto(ORIGIN);
  const video = await page.evaluate(async ({ total, first, crop, width, height, bitrate, FPS }) => {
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
      const bmp = await createImageBitmap(await (await fetch(`/${first + n}.jpg`)).blob(), ...(crop || []), { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
      const f = new VideoFrame(bmp, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(f, { keyFrame: n % (FPS * 2) === 0 });
      f.close(); bmp.close();
      while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
      if (failed) throw failed;
    }
    await enc.flush();
    return { samples, config };
  }, { total, first, crop, width, height, bitrate, FPS });
  const audio = sound ? await page.evaluate(soundtrack, sound) : null;
  await browser.close();
  return mp4({ width, height, fps: FPS, video, audio });
}

module.exports = { encode, FPS, ORIGIN };
