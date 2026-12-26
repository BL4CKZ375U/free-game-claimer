// The popup in other languages: every text translated, nothing cut off or wider than the
// popup, and Arabic from right to left. Uses the normal build (npm run build first).
// Usage: node tests/languages.cjs [language …]   FGC_SHOTS=folder also saves screenshots.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { ROOT, WORK, launchOptions } = require('./helpers.cjs');

const LANGS = process.argv.slice(2).length ? process.argv.slice(2) : ['de', 'ru', 'ar'];
const EXT = path.join(ROOT, 'dist', 'chrome');
const messages = (lang) => JSON.parse(fs.readFileSync(path.join(EXT, '_locales', lang.replace('-', '_'), 'messages.json'), 'utf8'));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

/** Games in every state, so that every kind of label is on screen. */
function sampleData() {
  const now = Date.now();
  const game = (store, id, extra = {}) => ({
    key: `${store}:${id}`, store, id, title: `Sample ${id}`, url: 'https://store.epicgames.com/en-US/free-games', image: '', status: 'available', firstSeen: now, ...extra,
  });
  const day = (n) => new Date(now + n * 86_400_000).toISOString();
  return {
    settings: { stores: { epic: true, steam: true, prime: true, gog: true, indiegala: true, itch: true, fab: true, stove: true, other: true }, interval: 'daily', welcomeDone: false },
    games: {
      epic: [game('epic', 'one', { endDate: day(3), note: '100% off sale' }), game('epic', 'two', { status: 'upcoming', startDate: day(3), endDate: day(9) }), game('epic', 'three', { regionLocked: true })],
      steam: [game('steam', 'four', { reviews: { total: 90, positive: 88 } }), game('steam', 'five')],
      other: [game('other', 'six', { status: 'manual' })],
    },
    claimed: { 'epic:old': { key: 'epic:old', store: 'epic', title: 'Sample old', url: 'https://store.epicgames.com/en-US/', how: 'claimed', verified: true, at: now - 86_400_000 } },
    attempts: { 'steam:five': { count: 3, at: now, status: 'unavailable', message: 'Not available in your region' } },
    codes: [{ code: 'AAAA-BBBB', title: 'Sample code', destination: 'gog', destinationName: 'GOG', url: 'https://www.gog.com/redeem' }],
    storeStatus: { epic: { status: 'ok' }, steam: { status: 'notLoggedIn' } },
    lastRun: { at: now - 300_000, trigger: 'manual', claimed: 0 },
    whatsNew: { version: '9.9.9' },
  };
}

async function testLanguage(lang) {
  const profile = path.join(WORK, `profile-lang-${lang}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(profile, { ...launchOptions(EXT, lang), viewport: { width: 420, height: 600 } });
  try {
    const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
    // The first start writes the default settings: only then the sample data, or it's overwritten.
    await sw.evaluate(async (data) => {
      while (!(await chrome.storage.local.get('settings')).settings) await new Promise((r) => setTimeout(r, 50));
      await new Promise((r) => setTimeout(r, 300));
      await chrome.storage.local.set(data);
    }, sampleData());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`chrome-extension://${sw.url().split('/')[2]}/popup/popup.html`);
    await page.waitForSelector('#settingsRoot h2', { state: 'attached' });
    await page.waitForTimeout(400);

    const blocks = await page.locator('.sub-options').count();
    check(`${lang}: the options of the eight stores that have some`, blocks === 8, `${blocks}`);
    const own = messages(lang);
    const en = messages('en');
    const root = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: getComputedStyle(document.documentElement).direction }));
    check(`${lang}: the popup is in this language`, root.lang === own.langTag.message, root.lang);
    check(`${lang}: reading direction`, root.dir === (lang === 'ar' ? 'rtl' : 'ltr'), root.dir);

    // English sentences that stayed: any text on the page that is an English message, unless
    // this language uses the very same words.
    const same = new Set(Object.values(own).map((m) => m.message));
    const english = new Set(Object.values(en).map((m) => m.message).filter((m) => !same.has(m) && !/\$\d/.test(m)));
    const texts = await page.evaluate(() => {
      const out = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) out.push(walk.currentNode.textContent.trim());
      for (const n of document.querySelectorAll('[title],[placeholder],[aria-label]')) for (const a of ['title', 'placeholder', 'aria-label']) if (n.getAttribute(a)) out.push(n.getAttribute(a));
      return out.filter(Boolean);
    });
    const left = [...new Set(texts.filter((x) => english.has(x.replace(/^(· |✓ )/, ''))))];
    check(`${lang}: no English text left`, !left.length && texts.length > 100, left.slice(0, 5).join(' | ') || `${texts.length} texts`);
    check(`${lang}: a saved message is translated`, texts.includes(own.noteSale.message) && texts.includes(own.noteRegion.message));

    for (const tab of ['games', 'history', 'settings']) {
      await page.click(`.tabs button[data-tab="${tab}"]`);
      const wide = await page.evaluate(() => {
        const bad = document.documentElement.scrollWidth > innerWidth ? [`page ${document.documentElement.scrollWidth} px`] : [];
        for (const n of document.querySelectorAll('button, .badge, .tabs, .row, .banner, h1, h2, h3, select')) {
          const r = n.getBoundingClientRect();
          if (!r.width) continue;
          if (r.left < -1 || r.right > innerWidth + 1 || (n.tagName === 'BUTTON' && n.scrollWidth > n.clientWidth + 1)) bad.push(`${n.className || n.tagName}: ${n.textContent.trim().slice(0, 40)}`);
        }
        return bad;
      });
      if (tab === 'history') {
        // On screen, the store's name and the date stay apart (right-to-left lines can mix them).
        const apart = await page.evaluate(() => {
          const node = [...document.querySelectorAll('.meta')].find((n) => n.offsetParent && n.textContent.includes('Epic Games')).firstChild;
          const box = (from, to) => { const r = document.createRange(); r.setStart(node, from); r.setEnd(node, to); return r.getBoundingClientRect(); };
          const dot = node.data.indexOf(' · ');
          const [name, date] = [box(0, dot), box(dot + 3, node.data.length)];
          return name.width > 0 && date.width > 0 && (name.right <= date.left + 1 || date.right <= name.left + 1);
        });
        check(`${lang}: the store's name and the date don't mix`, apart);
      }
      check(`${lang}: everything fits on "${tab}"`, !wide.length, wide.slice(0, 4).join(' | '));
      if (process.env.FGC_SHOTS) await page.screenshot({ path: path.join(process.env.FGC_SHOTS, `${lang}-${tab}.png`), fullPage: true });
    }
    // The warning before Steam is switched on (it's on in the sample data: off first).
    const steam = page.locator('#settingsRoot .store-block > label.row', { hasText: own.noteSteam.message }).locator('input.switch');
    await steam.click();
    await page.waitForTimeout(400);
    await steam.click();
    const risk = page.locator('dialog.risk');
    await risk.waitFor();
    const parts = await risk.evaluate((d) => [...d.querySelectorAll('h2, p, button')].map((n) => n.textContent));
    const want = [own.riskTitle.message.replace('$1', 'Steam'), own.riskSteam.message, own.cancel.message, own.allowAnyway.message];
    const fits = await risk.evaluate((d) => d.getBoundingClientRect().left >= 0 && d.getBoundingClientRect().right <= innerWidth && d.scrollWidth <= d.clientWidth);
    check(`${lang}: the Steam warning`, parts.join('|') === want.join('|') && fits, fits ? parts[0] : 'too wide');
    if (process.env.FGC_SHOTS) await page.screenshot({ path: path.join(process.env.FGC_SHOTS, `${lang}-risk.png`) });
    check(`${lang}: no errors`, !errors.length, errors.join(' | '));
  } finally {
    await ctx.close();
  }
}

(async () => {
  console.log('fgc:launched');
  await Promise.all(LANGS.map(testLanguage));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})();
