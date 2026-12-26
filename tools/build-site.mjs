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
const REPO = 'https://github.com/BL4CKZ375U/loot-magpie';
const SITE = 'https://bl4ckz375u.github.io/loot-magpie/';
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
  fill(layout, { title, description, body, base, version, repo: REPO, url: SITE + dir, head: base.startsWith('/') ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE + dir}">${dir ? '' : homeHead()}` });

// Relative links in the Markdown point into the repo: send them to GitHub.
function render(md) {
  const html = marked.parse(md, { gfm: true });
  return html.replace(/href="(?!https?:|#|mailto:)([^"]+)"/g, (_, p) => `href="${REPO}/blob/main/${p.replace(/^\.\//, '')}"`);
}

// Store links (site/links.json). chromeVersion is the version the Chrome Web Store has now:
// while it's older than the latest release, the page says so. Update it when an update is approved.
const links = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'links.json'), 'utf8'));
// For search engines, on the landing page only: what the app is (schema.org), and Google
// Search Console's proof of ownership (googleVerification: the code from its HTML tag).
function homeHead() {
  const app = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Loot Magpie',
    description: 'A browser extension that finds free PC games and claims them into your own store accounts.',
    applicationCategory: 'BrowserApplication',
    operatingSystem: 'Windows, macOS, Linux, ChromeOS',
    browserRequirements: links.firefox ? 'Chrome 116+, Edge, Brave, Opera or Firefox 140+' : 'Chrome 116+, Edge, Brave or Opera',
    softwareVersion: links.chromeVersion,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    isAccessibleForFree: true,
    license: `${REPO}/blob/main/LICENSE`,
    url: SITE,
    installUrl: links.chrome,
    image: `${SITE}img/share.png`,
    screenshot: `${SITE}img/popup-games.png`,
    sameAs: [REPO, links.chrome, links.firefox].filter(Boolean),
  };
  const verify = links.googleVerification ? `\n  <meta name="google-site-verification" content="${links.googleVerification}">` : '';
  return `${verify}\n  <script type="application/ld+json">${JSON.stringify(app)}</script>`;
}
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
    `        <p class="note"><strong>Version ${version} isn't in the Chrome Web Store yet.</strong> Until Chrome approves it, the store installs ${links.chromeVersion}, still under the old name, and some of what you see here comes with the update. <a href="changelog/">What's new in ${version}</a></p>`,
  firefoxNote: links.firefox
    ? `      <p id="firefox"><strong>Firefox</strong> (140 or newer): add it from <a href="${links.firefox}">Firefox Add-ons</a>.</p>`
    : `      <p id="firefox"><strong>Firefox</strong> (140 or newer): Mozilla is still reviewing it, and the link will be here once it's approved. Until then you can <a href="${REPO}#install">try it temporarily</a>; Firefox removes it again when it restarts.</p>`,
};
fs.writeFileSync(
  path.join(OUT, 'index.html'),
  page('Loot Magpie: claim free PC games automatically', 'A free browser extension that finds free PC games on Epic, GOG, itch.io and more, and claims them into your own accounts. Open source, no tracking.', fill(index, vars), '')
);

// The guide: each step's text next to its clip. The clip loops silently; people who ask
// their system for less motion get it with a play button instead.
const clip = (id) => {
  const alt = `Step ${id}: the clip shows what the text says`;
  const video = (attrs) => `<video ${attrs} playsinline width="992" height="800" poster="../video/guide/${id}.jpg" aria-label="${alt}"><source src="../video/guide/${id}.mp4" type="video/mp4"></video>`;
  return video('class="clip motion" autoplay muted loop') + video('class="clip still" controls preload="none"');
};
const guide = fs.readFileSync(path.join(ROOT, 'site', 'guide.html'), 'utf8').replace(/\{\{clip:(\w+)\}\}/g, (_, id) => clip(id));
fs.mkdirSync(path.join(OUT, 'guide'), { recursive: true });
fs.writeFileSync(
  path.join(OUT, 'guide', 'index.html'),
  page('How to use Loot Magpie: a two-minute guide', 'Install it, switch on your stores, and let it claim free PC games: every feature and setting, step by step, with short clips.', fill(guide, {
    ...vars,
    firefoxButton: vars.firefoxButton.replace('"#firefox"', '"../#firefox"'),
    firefoxLine: links.firefox ? `For Firefox, add it from <a href="${links.firefox}">Firefox Add-ons</a>.` : 'Firefox: <a href="../#firefox">still in review</a>.',
  }), 'guide/')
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
  ['privacy', 'Privacy policy: Loot Magpie', 'Loot Magpie collects nothing and sends nothing about you anywhere. How that is enforced.', render(fs.readFileSync(path.join(ROOT, 'PRIVACY.md'), 'utf8'))],
  ['changelog', 'Changelog: Loot Magpie', 'Every version of Loot Magpie and what changed.', changelogHtml()],
]) {
  fs.mkdirSync(path.join(OUT, dir), { recursive: true });
  fs.writeFileSync(path.join(OUT, dir, 'index.html'), page(title, description, `<article class="doc">${body}</article>`, `${dir}/`));
}
// Shown for any address that doesn't exist, at any depth: its links start at the site's root.
fs.writeFileSync(
  path.join(OUT, '404.html'),
  page('Page not found: Loot Magpie', 'This page does not exist.', '<article class="doc"><h1>This page doesn\'t exist</h1><p>The link may be old. <a href="/loot-magpie/">Go to the start page</a>.</p></article>', '', '/loot-magpie/')
);

// robots.txt can't be used here: it only counts at the root of the domain, which GitHub owns.
fs.writeFileSync(
  path.join(OUT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', 'guide/', 'privacy/', 'changelog/'].map((d) => `  <url><loc>${SITE + d}</loc></url>`).join('\n')}\n</urlset>\n`
);

fs.copyFileSync(path.join(ROOT, 'site', 'style.css'), path.join(OUT, 'style.css'));
for (const f of ['popup-games.png', 'popup-claiming.png']) {
  fs.copyFileSync(path.join(ROOT, 'site', 'img', f), path.join(OUT, 'img', f));
}
fs.copyFileSync(path.join(ROOT, 'docs', 'store', 'promo-marquee.png'), path.join(OUT, 'img', 'share.png'));
for (const f of ['icon-32.png', 'icon-128.png']) fs.copyFileSync(path.join(ROOT, 'src', 'icons', f), path.join(OUT, 'img', f));
fs.cpSync(path.join(ROOT, 'site', 'video'), path.join(OUT, 'video'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'docs', 'brand', 'badge.webp'), path.join(OUT, 'img', 'badge.webp'));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`site ${version} → ${path.relative(ROOT, OUT)}/`);
