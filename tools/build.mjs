// Builds dist/chrome and dist/firefox from src/, plus a zip for each.
// Usage: node tools/build.mjs
import { cpSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const pkg = JSON.parse((await import('node:fs')).readFileSync(join(root, 'package.json'), 'utf8'));

const common = (js, matches, extra = {}) => ({
  matches,
  js: ['content/common.js', `content/${js}.js`],
  run_at: 'document_idle',
  ...extra,
});

const base = {
  manifest_version: 3,
  name: 'Free Game Claimer',
  version: pkg.version,
  description:
    'Automatically finds and claims free game giveaways on Epic Games Store, Steam, GOG, IndieGala and Prime Gaming using your existing logins.',
  icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' },
  action: {
    default_popup: 'popup/popup.html',
    default_title: 'Free Game Claimer',
    default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png' },
  },
  permissions: ['alarms', 'storage', 'notifications'],
  host_permissions: [
    '*://*.epicgames.com/*',
    '*://store.steampowered.com/*',
    '*://*.gog.com/*',
    '*://*.indiegala.com/*',
    '*://gaming.amazon.com/*',
    '*://luna.amazon.com/*',
    '*://www.amazon.com/ap/*',
  ],
  content_scripts: [
    common('epic', ['*://store.epicgames.com/*', '*://www.epicgames.com/*'], { all_frames: true }),
    common('steam', ['*://store.steampowered.com/*']),
    common('gog', ['*://www.gog.com/*', '*://login.gog.com/*']),
    common('indiegala', ['*://*.indiegala.com/*']),
    common('prime', ['*://gaming.amazon.com/*', '*://luna.amazon.com/*', '*://www.amazon.com/ap/*']),
  ],
};

const targets = {
  chrome: {
    ...base,
    minimum_chrome_version: '116',
    background: { service_worker: 'background.js', type: 'module' },
  },
  firefox: {
    ...base,
    background: { scripts: ['background.js'], type: 'module' },
    browser_specific_settings: {
      gecko: {
        id: 'free-game-claimer@example.org',
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['none'] },
      },
    },
  },
};

rmSync(dist, { recursive: true, force: true });
for (const [name, manifest] of Object.entries(targets)) {
  const out = join(dist, name);
  mkdirSync(out, { recursive: true });
  cpSync(src, out, { recursive: true });
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const zip = join(dist, `free-game-claimer-${name}-${pkg.version}.zip`);
  if (existsSync(zip)) rmSync(zip);
  execFileSync('zip', ['-qr', '-X', zip, '.'], { cwd: out });
  console.log(`built ${name}: ${out}  →  ${zip}`);
}
