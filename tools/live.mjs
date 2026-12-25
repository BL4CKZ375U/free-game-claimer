// Tries the built extension on the real stores, in a browser of its own: a separate Chromium
// profile outside the repo, so nobody's everyday browser is touched. For maintainers.
//
//   npm run live -- login [stove,itch]  opens that browser, without the extension or any remote
//                                       control: sign in to the stores there once, then close it
//   npm run live -- run stove,itch      loads dist/chrome, checks those stores and claims, prints the log
//       --list      only list, claim nothing       --retry   forget earlier failed attempts first
//       --set k=v   a setting (true/false/number)   --minutes n   time limit (default 8)
//
// The profile holds the store sign-ins: keep it private. FGC_LIVE_DIR changes where it is.
// A real check claims real (free) games in the account that is signed in there. When a store
// shows a captcha or a sign-in page, it is left for the person at the keyboard.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.env.FGC_LIVE_DIR || path.join(os.homedir(), '.fgc-live');
const PROFILE = path.join(DIR, 'profile');
const EXT = path.join(DIR, 'extension'); // always the same path: the extension keeps its id and its data
fs.mkdirSync(PROFILE, { recursive: true });

const LOGIN_PAGES = {
  stove: 'https://store.onstove.com/en',
  epic: 'https://store.epicgames.com/en-US/',
  fab: 'https://www.fab.com/',
  steam: 'https://store.steampowered.com/login/',
  gog: 'https://www.gog.com/en/',
  indiegala: 'https://www.indiegala.com/login',
  itch: 'https://itch.io/login',
};

// Without this, sign-ins that last until the browser closes are lost.
const KEEP_SESSIONS = '--restore-last-session';

const [command, ...args] = process.argv.slice(2);
const has = (name) => args.includes(name);
const values = (name) => args.flatMap((a, i) => (args[i - 1] === name ? [a] : []));

if (command === 'login') {
  // Windows can refuse this sandbox layer access to Playwright's folder, and pages then don't load.
  // The rest of the browser's sandbox stays on.
  const NETWORK = '--disable-features=NetworkServiceSandbox';
  const pages = args[0] ? args[0].split(',').map((k) => LOGIN_PAGES[k]).filter(Boolean) : Object.values(LOGIN_PAGES);
  const browser = spawn(chromium.executablePath(), [`--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--start-maximized', KEEP_SESSIONS, NETWORK, ...pages], { stdio: 'ignore' });
  console.log('Sign in to the stores, then close the browser window.');
  browser.on('exit', () => console.log('The sign-in browser was closed.'));
} else if (command === 'run') {
  process.exit(await run());
} else {
  console.log('Usage: npm run live -- login | run <store,store> [--list] [--retry] [--set key=value] [--minutes n]');
  process.exit(1);
}

async function run() {
  const stores = (args[0] || '').split(',').filter(Boolean);
  const until = Date.now() + (Number(values('--minutes')[0]) || 8) * 60_000;
  fs.rmSync(EXT, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'dist', 'chrome'), EXT, { recursive: true });
  // Site access is granted up front in this copy, as in tests/helpers.cjs.
  const file = path.join(EXT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  manifest.host_permissions = [...manifest.host_permissions, ...(manifest.optional_host_permissions || [])];
  delete manifest.optional_host_permissions;
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2));

  // Not headless: some stores answer a headless browser with a bot check.
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    headless: false,
    viewport: null,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--mute-audio', '--lang=en-US', KEEP_SESSIONS],
  });
  try {
    const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
    const read = () => sw.evaluate(() => chrome.storage.local.get(null));
    for (let i = 0; i < 50 && !(await read()).settings; i++) await new Promise((r) => setTimeout(r, 200));
    const known = Object.keys((await read()).settings.stores);
    const wrong = stores.filter((s) => !known.includes(s));
    if (!stores.length || wrong.length) {
      console.log(`Which stores? ${wrong.length ? `Unknown: ${wrong.join(', ')}. ` : ''}Known: ${known.join(', ')}`);
      return 1;
    }
    const set = Object.fromEntries(values('--set').map((s) => {
      const [k, v] = s.split('=');
      return [k, v === 'true' ? true : v === 'false' ? false : Number.isNaN(Number(v)) ? v : Number(v)];
    }));
    await sw.evaluate(async ({ stores, set, list, retry }) => {
      await chrome.alarms.clearAll(); // only the check started below
      const { settings } = await chrome.storage.local.get('settings');
      for (const k of Object.keys(settings.stores)) settings.stores[k] = stores.includes(k);
      Object.assign(settings, { autoClaim: !list, runOnStartup: false, interval: 'manual', welcomeDone: true }, set);
      await chrome.storage.local.set({ settings, ...(retry ? { attempts: {} } : {}) });
    }, { stores, set, list: has('--list'), retry: has('--retry') });

    const page = await ctx.newPage();
    await page.goto(`chrome-extension://${new URL(sw.url()).host}/popup/popup.html`);
    const start = Date.now();
    await page.evaluate(() => chrome.runtime.sendMessage({ type: 'fgc:runNow' }));
    const printed = new Set();
    let finished = false;
    while (!finished && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 1000));
      const lines = ((await read()).log || []).filter((l) => l.at >= start - 1000).sort((a, b) => a.at - b.at);
      for (const l of lines) {
        const id = `${l.at} ${l.msg}`;
        if (printed.has(id)) continue;
        printed.add(id);
        console.log(`${new Date(l.at).toISOString().slice(11, 19)} ${l.level === 'error' ? 'ERR ' : ''}${l.msg}`);
        if (/^Check finished/.test(l.msg)) finished = true;
      }
    }
    if (!finished) console.log('Stopped: the time limit was reached before the check finished.');
    const s = await read();
    console.log(`\n${manifest.version_name || manifest.version}`);
    for (const k of stores) {
      const games = s.games?.[k] || [];
      console.log(`${k}: ${s.storeStatus?.[k]?.status || 'not checked'}${s.storeStatus?.[k]?.message ? ` (${s.storeStatus[k].message})` : ''}, ${games.length} listed`);
      for (const g of games) {
        const c = s.claimed?.[g.key];
        const a = s.attempts?.[g.key];
        console.log(`  ${g.title}: ${c ? `${c.how}${c.verified ? ', in the library' : ''}` : a ? `${a.status} (${a.message})` : g.status}`);
      }
    }
    if (s.wheel) console.log(`wheel: ${s.wheel.status}, next ${new Date(s.wheel.nextAt).toISOString()}`);
    await page.reload();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(DIR, 'popup.png') });
    return finished ? 0 : 1;
  } finally {
    await ctx.close();
  }
}
