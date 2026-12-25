// Update test: installs the last released version, fills it with a user's saved data,
// then updates it in place to the current build (same profile, same extension ID, as a
// store update does) and checks nothing the user had was lost.
//
// The old version is built from git: the newest commit before this one whose
// package.json has a final version (no "-rc"), or FGC_UPGRADE_FROM=<commit>.
// Needs the full git history (CI checks out with fetch-depth: 0). Run `npm run build` first.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ROOT, WORK, launchOptions } = require('./helpers.cjs');

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const current = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

function findOldCommit() {
  if (process.env.FGC_UPGRADE_FROM) return process.env.FGC_UPGRADE_FROM;
  for (const c of git('rev-list', 'HEAD').split('\n')) {
    let v;
    try { v = JSON.parse(git('show', `${c}:package.json`)).version; } catch { continue; }
    if (!v.includes('-') && v !== current) return c;
  }
  return null;
}

// The extension's folder must keep its path: an unpacked extension's ID comes from it.
const EXT = path.join(WORK, 'ext-upgrade');
function install(fromDir) {
  fs.rmSync(EXT, { recursive: true, force: true });
  fs.cpSync(fromDir, EXT, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
  m.host_permissions = [...m.host_permissions, ...(m.optional_host_permissions || [])];
  delete m.optional_host_permissions;
  fs.writeFileSync(path.join(EXT, 'manifest.json'), JSON.stringify(m, null, 2));
  return m.version_name || m.version;
}

async function open(profile) {
  const ctx = await chromium.launchPersistentContext(profile, launchOptions(EXT));
  // Nothing reaches the real stores.
  await ctx.route(/^https?:/, (route) => route.abort());
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  return { ctx, sw, id: new URL(sw.url()).host };
}

const DAY = 86_400_000;
const now = Date.now();
// What a user who has used the extension for a while has saved.
const SAVED = {
  settings: {
    stores: { epic: true, steam: true, prime: false, gog: true, indiegala: true, fab: false, other: true },
    interval: 'daily',
    dailyHour: 7,
    autoClaim: true,
    notifyNew: true,
    epicPace: false,
    steamSkipAi: false,
    steamMinReviews: 50,
    gogUnsubscribe: false,
    otherPlatforms: { ubisoft: false, itchio: true, battlenet: true, origin: false, 'drm-free': true },
    welcomeDone: true,
  },
  claimed: {
    'epic:hollow-lantern': { key: 'epic:hollow-lantern', store: 'epic', title: 'Hollow Lantern', how: 'claimed', at: now - 40 * DAY },
    'gog:giveaway:quiet_harbor': { key: 'gog:giveaway:quiet_harbor', store: 'gog', title: 'Quiet Harbor', how: 'claimed', at: now - 9 * DAY },
    'indiegala:my-witch': { key: 'indiegala:my-witch', store: 'indiegala', title: 'Lantern Witch', how: 'owned', at: now - 2 * DAY },
  },
  attempts: { 'epic:storm-ridge': { at: now - DAY, count: 2, status: 'captcha', message: 'Security check' } },
  ignored: { 'steam:999': { title: 'Ignored Thing', at: now - 3 * DAY } },
  codes: [{ key: 'prime:code1', title: 'Code Game', code: 'AAAA-BBBB-CCCC', platform: 'gog', at: now - 5 * DAY }],
  seen: { 'epic:hollow-lantern': now - 40 * DAY },
  autoClaimAsk: { never: true },
};

(async () => {
  const old = findOldCommit();
  if (!old) {
    console.log('SKIP  upgrade: no earlier final version in the git history (shallow clone?)');
    return;
  }
  const oldVersion = JSON.parse(git('show', `${old}:package.json`)).version;

  // Build the old version from its own sources, with this checkout's node_modules.
  const src = path.join(WORK, 'upgrade-src');
  fs.rmSync(src, { recursive: true, force: true });
  fs.mkdirSync(src, { recursive: true });
  // Through a file and a relative path: GNU tar reads "C:" in a Windows path as a host name.
  git('archive', `--output=${path.join(WORK, 'upgrade-src.tar')}`, old);
  execFileSync('tar', ['-xf', '../upgrade-src.tar'], { cwd: src });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(src, 'node_modules'), 'junction'); // a junction needs no admin rights on Windows
  try {
    execFileSync('node', ['tools/build.mjs'], { cwd: src, stdio: 'pipe' });
  } catch (e) {
    // Versions up to 2.0.1 zip with `zip`, which Windows lacks. The Chrome folder is complete
    // by then, and it's all this test needs.
    const onlyZipMissing = process.platform === 'win32' && String(e.stderr).includes('spawnSync zip ENOENT');
    if (!onlyZipMissing || !fs.existsSync(path.join(src, 'dist', 'chrome', 'manifest.json'))) throw e;
  }

  const profile = path.join(WORK, 'profile-upgrade');
  fs.rmSync(profile, { recursive: true, force: true });

  // 1. The old version, with the user's data.
  install(path.join(src, 'dist', 'chrome'));
  const { ctx, sw, id } = await open(profile);
  const oldManifest = await sw.evaluate(() => chrome.runtime.getManifest().version_name || chrome.runtime.getManifest().version);
  // On install the old version saves its default settings: wait for that first, or it can
  // land after the user's data below and replace their settings (a race only a test hits).
  for (let i = 0; i < 40; i++) {
    if ((await sw.evaluate(() => chrome.storage.local.get('settings'))).settings) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  await new Promise((r) => setTimeout(r, 1000));
  await sw.evaluate((data) => chrome.storage.local.set(data), SAVED);
  await new Promise((r) => setTimeout(r, 1000));
  const seeded = await sw.evaluate(() => chrome.storage.local.get('settings'));
  if (seeded.settings?.dailyHour !== SAVED.settings.dailyHour) throw new Error('setup: the old version overwrote the saved settings');

  await ctx.close();

  // 2. Update in place to the current build: new files in the same folder, then the
  //    browser starts again. (A live reload can't be tested: Chrome blocks reloading an
  //    extension loaded from the command line. So "What's new", which needs Chrome's
  //    update event, isn't checked here.)
  const newVersion = install(path.join(ROOT, 'dist', 'chrome'));
  const second = await open(profile);
  const sameId = second.id === id;
  const ctx2 = second.ctx;
  // Give the new version's startup a moment to write anything it writes.
  await new Promise((r) => setTimeout(r, 3000));
  const after = await second.sw.evaluate(() => chrome.storage.local.get(null));
  const runningVersion = await second.sw.evaluate(() => chrome.runtime.getManifest().version_name || chrome.runtime.getManifest().version);

  // 3. The popup still shows the user's history.
  const page = await ctx2.newPage();
  await page.goto(`chrome-extension://${id}/popup/popup.html`);
  await page.click('.tabs button[data-tab="history"]');
  await page.waitForTimeout(500);
  const historyText = await page.locator('body').innerText();
  await ctx2.close();
  fs.rmSync(profile, { recursive: true, force: true });

  // Storage hands keys back in its own order: compare without it.
  const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
  const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
  const problems = [];
  if (!sameId) problems.push('the extension ID changed (test setup problem)');
  if (runningVersion !== newVersion) problems.push(`the browser still runs ${runningVersion}, not ${newVersion}`);
  for (const [k, v] of Object.entries(SAVED.settings)) {
    // The update may add entries for stores that are new to the user, but must keep theirs.
    const got = after.settings?.[k];
    const kept = v && typeof v === 'object' && got ? Object.fromEntries(Object.keys(v).map((x) => [x, got[x]])) : got;
    if (!same(kept, v)) problems.push(`setting "${k}" changed: ${JSON.stringify(v)} -> ${JSON.stringify(after.settings?.[k])}`);
  }
  for (const [store, on] of Object.entries(after.settings?.stores || {})) {
    if (on && !(store in SAVED.settings.stores)) problems.push(`the update switched on a new store: ${store}`);
  }
  for (const k of ['claimed', 'attempts', 'ignored', 'codes', 'seen', 'autoClaimAsk']) {
    if (!same(after[k], SAVED[k])) problems.push(`"${k}" changed: ${JSON.stringify(after[k]).slice(0, 200)}`);
  }
  for (const t of ['Hollow Lantern', 'Quiet Harbor', 'Lantern Witch']) if (!historyText.includes(t)) problems.push(`"${t}" is missing from the Claimed tab`);

  console.log(`update ${oldManifest} (${old.slice(0, 7)}) -> ${newVersion}`);
  if (problems.length) {
    console.log(`FAIL  upgrade\n  - ${problems.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`PASS  upgrade: settings, history, codes and ignored games all kept (from ${oldVersion})`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
