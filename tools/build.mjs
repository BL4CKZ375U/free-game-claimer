// Builds dist/chrome and dist/firefox from src/, plus a zip for each.
// Usage: node tools/build.mjs [--out <dir>]   (default: dist/)
import * as fsSync from 'node:fs';
import { cpSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const outArg = process.argv.indexOf('--out');
// Absolute, because zip runs with its cwd inside the output folder.
const dist = outArg > 0 && process.argv[outArg + 1] ? resolve(process.argv[outArg + 1]) : join(root, 'dist');
const pkg = JSON.parse(fsSync.readFileSync(join(root, 'package.json'), 'utf8'));

// Versioning (see the Versioning section of README.md): package.json holds the
// full SemVer version, e.g. "2.0.0" or a release candidate "2.0.0-rc.3".
// Browsers only accept dot-separated numbers in `version`, so the manifest gets
// the numeric core and Chrome also shows the full string as `version_name`.
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.(\d+))?$/;
const semver = pkg.version.match(SEMVER);
if (!semver) throw new Error(`package.json version "${pkg.version}" is not MAJOR.MINOR.PATCH or MAJOR.MINOR.PATCH-rc.N`);
const coreVersion = `${semver[1]}.${semver[2]}.${semver[3]}`;

// Every version must have its CHANGELOG.md entry before it can be built.
const changelog = fsSync.readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
if (!changelog.includes(`## [${pkg.version}]`)) {
  throw new Error(`CHANGELOG.md has no "## [${pkg.version}]" entry. Add one (move the Unreleased notes into it) before building.`);
}


const { STORES } = await import(pathToFileURL(join(src, 'shared', 'constants.js')).href);
const required = [];
const optional = [];
for (const store of Object.values(STORES)) (store.required ? required : optional).push(...store.origins);
const uniq = (list) => [...new Set(list)];

// Content-Security-Policy for the popup and background: a hard, browser-enforced
// limit on where the extension's own pages can connect. Only the store sites are
// allowed; there is no analytics, update or reporting endpoint, and adding one
// would need a change here. Cover images may load from the stores' image CDNs.
// itch.io's creator sites (*.itch.io) are left out: only claim tabs open those.
const storeOrigins = uniq([...required, ...optional].map((o) => o.replace(/\/\*$/, '')).filter((o) => !o.includes('*')));
const imageHosts = [
  'https://*.steamstatic.com', 'https://*.akamaihd.net', 'https://*.epicgames.com', 'https://*.gog-statics.com',
  'https://*.gog.com', 'https://*.indiegalacdn.com', 'https://*.indiegala.com', 'https://*.media-amazon.com',
  'https://*.ssl-images-amazon.com', 'https://*.fab.com', 'https://img.itch.zone', 'https://d2x8kymwjom7h7.cloudfront.net', 'https://www.gamerpower.com',
];
const csp = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self'",
  `img-src 'self' data: ${imageHosts.join(' ')}`,
  `connect-src ${storeOrigins.join(' ')}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

// Store pages are scripted only in tabs the extension opens itself, injected with
// the scripting API, so there are no static content scripts. Epic and Steam are
// granted at install; the other stores ask for their site when switched on.
const base = {
  manifest_version: 3,
  // The name and description come from src/_locales/<lang>/messages.json, in the browser's language.
  default_locale: 'en',
  name: '__MSG_extName__',
  short_name: 'Loot Magpie',
  version: coreVersion,
  description: '__MSG_extDescription__',
  homepage_url: 'https://bl4ckz375u.github.io/loot-magpie/',
  icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' },
  action: {
    default_popup: 'popup/popup.html',
    default_title: 'Loot Magpie',
    default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png' },
  },
  permissions: ['alarms', 'storage', 'notifications', 'scripting'],
  host_permissions: uniq(required),
  optional_host_permissions: uniq(optional).filter((o) => !required.includes(o)),
  content_security_policy: { extension_pages: csp },
};

const targets = {
  chrome: {
    ...base,
    version_name: pkg.version,
    minimum_chrome_version: '116',
    background: { service_worker: 'background.js', type: 'module' },
  },
  firefox: {
    ...base,
    background: { scripts: ['background.js'], type: 'module' },
    browser_specific_settings: {
      gecko: {
        // Permanent: Firefox and addons.mozilla.org identify the add-on by this. Never change it
        // (2.2.1 did, with the new name, before Firefox had any users).
        id: 'loot-magpie@bl4ckz375u.github.io',
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['none'] },
      },
      gecko_android: { strict_min_version: '142.0' },
    },
  },
};

// Windows has no `zip`, but ships bsdtar, which writes zips. It's called by its full path
// because Git Bash puts GNU tar, which can't, first. Entries are named one by one so they
// have no "./" prefix.
function makeZip(zip, dir) {
  if (process.platform !== 'win32') {
    execFileSync('zip', ['-qr', '-X', zip, '.'], { cwd: dir });
    return;
  }
  const tar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  execFileSync(tar, ['--format', 'zip', '-cf', zip, ...fsSync.readdirSync(dir)], { cwd: dir });
}

rmSync(dist, { recursive: true, force: true });
for (const [name, manifest] of Object.entries(targets)) {
  const out = join(dist, name);
  mkdirSync(out, { recursive: true });
  cpSync(src, out, { recursive: true, filter: (f) => !f.endsWith('.d.ts') }); // type declarations are for the checker only
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const zip = join(dist, `loot-magpie-${name}-${pkg.version}.zip`);
  if (existsSync(zip)) rmSync(zip);
  makeZip(zip, out);
  console.log(`built ${name} ${pkg.version} (manifest ${coreVersion}): ${out}  →  ${zip}`);
}
