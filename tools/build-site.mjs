// Builds the GitHub Pages site into _site/: the landing page (site/index.html), plus
// /privacy/ and /changelog/ rendered from PRIVACY.md and CHANGELOG.md, so each
// text has one source. Published by .github/workflows/pages.yml.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_site');
const REPO = 'https://github.com/BL4CKZ375U/free-game-claimer';
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
// The site shows the latest final release, not a release candidate in progress.
const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const released = changelog.match(/^## \[(\d+\.\d+\.\d+)\] — (\d{4}-\d{2}-\d{2})/m);
const version = released ? released[1] : pkg.version;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'img'), { recursive: true });

const fill = (html, vars) => html.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : ''));
const layout = fs.readFileSync(path.join(ROOT, 'site', 'layout.html'), 'utf8');
const page = (title, description, body, depth) =>
  fill(layout, { title, description, body, base: depth ? '../' : '', version, repo: REPO });

// Relative links in the Markdown point into the repo: send them to GitHub.
function render(md) {
  const html = marked.parse(md, { gfm: true });
  return html.replace(/href="(?!https?:|#|mailto:)([^"]+)"/g, (_, p) => `href="${REPO}/blob/main/${p.replace(/^\.\//, '')}"`);
}

// Store links (site/links.json): until a listing is live, its button offers the GitHub release.
const links = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'links.json'), 'utf8'));
const button = (url, label, cls) =>
  url
    ? `<a class="button ${cls}" href="${url}">${label}</a>`
    : `<a class="button ${cls}" href="${REPO}/releases/latest">${label.replace('Add to', 'Download for')} <small>· store listing soon</small></a>`;
const index = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
fs.writeFileSync(
  path.join(OUT, 'index.html'),
  page('Free Game Claimer: free games, claimed for you', 'A private browser extension for Chrome and Firefox that finds free games on Epic, Steam, GOG, IndieGala, Prime Gaming and Fab and claims them with the logins already in your browser.', fill(index, { version, repo: REPO, chromeButton: button(links.chrome, 'Add to Chrome', ''), firefoxButton: button(links.firefox, 'Add to Firefox', 'secondary') }), 0)
);

for (const [dir, file, title, description] of [
  ['privacy', 'PRIVACY.md', 'Privacy policy: Free Game Claimer', 'Free Game Claimer collects nothing and sends nothing anywhere. How that is enforced.'],
  ['changelog', 'CHANGELOG.md', 'Changelog: Free Game Claimer', 'Every version of Free Game Claimer and what changed.'],
]) {
  let md = fs.readFileSync(path.join(ROOT, file), 'utf8');
  if (dir === 'changelog') md = md.replace(/^## \[Unreleased\]\n+(?=## )/m, ''); // nothing to show while empty
  fs.mkdirSync(path.join(OUT, dir), { recursive: true });
  fs.writeFileSync(path.join(OUT, dir, 'index.html'), page(title, description, `<article class="doc">${render(md)}</article>`, 1));
}

fs.copyFileSync(path.join(ROOT, 'site', 'style.css'), path.join(OUT, 'style.css'));
for (const f of ['screenshot-1.png', 'screenshot-2.png', 'screenshot-3.png', 'screenshot-4.png', 'icon-128.png']) {
  fs.copyFileSync(path.join(ROOT, 'docs', 'store', f), path.join(OUT, 'img', f));
}
fs.copyFileSync(path.join(ROOT, 'src', 'icons', 'icon-48.png'), path.join(OUT, 'img', 'icon-48.png'));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`site ${version} → ${path.relative(ROOT, OUT)}/`);
