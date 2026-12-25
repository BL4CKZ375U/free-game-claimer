// Builds the GitHub Pages site into _site/: the landing page (site/index.html), plus
// /privacy/ and /changelog/ rendered from PRIVACY.md and CHANGELOG.md, so each
// text has one source. Published by .github/workflows/pages.yml.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { STORES } from '../src/shared/constants.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_site');
const REPO = 'https://github.com/BL4CKZ375U/free-game-claimer';
const SITE = 'https://bl4ckz375u.github.io/free-game-claimer/';
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
// The site shows the latest final release, not a release candidate in progress.
const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const released = changelog.match(/^## \[(\d+\.\d+\.\d+)\] — (\d{4}-\d{2}-\d{2})/m);
const version = released ? released[1] : pkg.version;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'img'), { recursive: true });

const fill = (html, vars) => html.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : ''));
const layout = fs.readFileSync(path.join(ROOT, 'site', 'layout.html'), 'utf8');
// dir: the page's folder on the site ('' = the landing page).
const page = (title, description, body, dir, base = dir ? '../' : '') =>
  fill(layout, { title, description, body, base, version, repo: REPO, url: SITE + dir });

// Relative links in the Markdown point into the repo: send them to GitHub.
function render(md) {
  const html = marked.parse(md, { gfm: true });
  return html.replace(/href="(?!https?:|#|mailto:)([^"]+)"/g, (_, p) => `href="${REPO}/blob/main/${p.replace(/^\.\//, '')}"`);
}

// Store links (site/links.json). chromeVersion is the version the Chrome Web Store has now:
// while it's older than the latest release, the page says so. Update it when an update is approved.
const links = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'links.json'), 'utf8'));
const button = (url, label, cls) => `<a class="button ${cls}" href="${url}">${label}</a>`;
const index = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');

// The store list is written by hand: a store added to the extension must be added there too.
const listed = index.match(/<dl class="stores">[\s\S]*?<\/dl>/)?.[0] || '';
const missing = Object.values(STORES).map((s) => s.name.replace(/ \(.*/, '')).filter((n) => !listed.includes(`<dt>${n}</dt>`));
if (missing.length) throw new Error(`site/index.html doesn't list: ${missing.join(', ')}`);

const vars = {
  version,
  repo: REPO,
  chromeUrl: links.chrome,
  chromeButton: button(links.chrome, 'Add to Chrome', ''),
  firefoxButton: links.firefox ? button(links.firefox, 'Add to Firefox', 'secondary') : button('#firefox', 'Firefox: in review', 'secondary'),
  updateNote: links.chromeVersion === version ? '' :
    `        <p class="note"><strong>Version ${version} is waiting for Chrome's review.</strong> Until it's approved, the Chrome Web Store installs ${links.chromeVersion}, and some of what you see here comes with the update. <a href="changelog/">What's new in ${version}</a></p>`,
  firefoxNote: links.firefox
    ? `      <p id="firefox"><strong>Firefox</strong> (140 or newer): add it from <a href="${links.firefox}">Firefox Add-ons</a>.</p>`
    : `      <p id="firefox"><strong>Firefox</strong> (140 or newer): Mozilla is still reviewing it, and the link will be here once it's approved. Until then you can <a href="${REPO}#install">try it temporarily</a>; Firefox removes it again when it restarts.</p>`,
};
fs.writeFileSync(
  path.join(OUT, 'index.html'),
  page('Free Game Claimer: free games, claimed for you', 'A free, private browser extension that finds game giveaways and claims them into your own store accounts, with the logins already in your browser.', fill(index, vars), '')
);

// The changelog page: final versions in full, each one's release candidates folded away,
// and nothing that isn't released yet.
function changelogHtml() {
  const [intro, ...sections] = changelog.split(/^(?=## \[)/m);
  let html = render(intro.split('\n').slice(0, 3).join('\n'));
  let candidates = '';
  const flush = () => {
    if (candidates) html += `<details><summary>Release candidates</summary>${candidates}</details>`;
    candidates = '';
  };
  for (const s of sections) {
    if (/^## \[Unreleased/.test(s)) continue;
    if (/^## \[[^\]]+-rc\./.test(s)) { candidates += render(s); continue; }
    flush();
    html += render(s);
  }
  flush();
  return html;
}

for (const [dir, title, description, body] of [
  ['privacy', 'Privacy policy: Free Game Claimer', 'Free Game Claimer collects nothing and sends nothing about you anywhere. How that is enforced.', render(fs.readFileSync(path.join(ROOT, 'PRIVACY.md'), 'utf8'))],
  ['changelog', 'Changelog: Free Game Claimer', 'Every version of Free Game Claimer and what changed.', changelogHtml()],
]) {
  fs.mkdirSync(path.join(OUT, dir), { recursive: true });
  fs.writeFileSync(path.join(OUT, dir, 'index.html'), page(title, description, `<article class="doc">${body}</article>`, `${dir}/`));
}
// Shown for any address that doesn't exist, at any depth: its links start at the site's root.
fs.writeFileSync(
  path.join(OUT, '404.html'),
  page('Page not found: Free Game Claimer', 'This page does not exist.', '<article class="doc"><h1>This page doesn\'t exist</h1><p>The link may be old. <a href="/free-game-claimer/">Go to the start page</a>.</p></article>', '', '/free-game-claimer/')
);

fs.copyFileSync(path.join(ROOT, 'site', 'style.css'), path.join(OUT, 'style.css'));
for (const f of ['popup-games.png', 'popup-claiming.png']) {
  fs.copyFileSync(path.join(ROOT, 'site', 'img', f), path.join(OUT, 'img', f));
}
fs.copyFileSync(path.join(ROOT, 'docs', 'store', 'promo-marquee.png'), path.join(OUT, 'img', 'share.png'));
fs.copyFileSync(path.join(ROOT, 'src', 'icons', 'icon-48.png'), path.join(OUT, 'img', 'icon-48.png'));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`site ${version} → ${path.relative(ROOT, OUT)}/`);
