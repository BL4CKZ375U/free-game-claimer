// Shared by the test scripts: where they work, and the test copy of the extension.
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
// Profiles and the test build live outside the repo.
const WORK = process.env.FGC_TEST_DIR || path.join(os.tmpdir(), 'fgc-tests');
fs.mkdirSync(WORK, { recursive: true });

/**
 * A copy of dist/chrome with every optional site granted up front (a headless browser
 * can't answer the permission prompt). Run `npm run build` first.
 */
function testBuild(name = 'ext-test') {
  const src = path.join(ROOT, 'dist', 'chrome');
  if (!fs.existsSync(path.join(src, 'manifest.json'))) throw new Error('dist/chrome is missing: run "npm run build" first');
  const out = path.join(WORK, name);
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(src, out, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  m.host_permissions = [...m.host_permissions, ...(m.optional_host_permissions || [])];
  delete m.optional_host_permissions;
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(m, null, 2));
  return out;
}

/** Launch options for Chromium with the extension loaded. */
function launchOptions(ext) {
  return {
    headless: true,
    channel: 'chromium', // the new headless mode, which runs extensions
    serviceWorkers: 'allow',
    // The last two avoid Chromium tab crashes on small CI machines ("Target crashed").
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--disable-dev-shm-usage', '--disable-gpu'],
  };
}

module.exports = { ROOT, WORK, testBuild, launchOptions };
