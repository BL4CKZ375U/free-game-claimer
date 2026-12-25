// Writes the per-version details sent to addons.mozilla.org with a release (see
// .github/workflows/release.yml), and the listing's name, texts, links and category, taken
// from docs/STORE-LISTING.md, so that file is the one to edit. Screenshots and the privacy
// policy are added by hand on addons.mozilla.org.
// Usage: node tools/amo-metadata.mjs release-notes.md > amo-metadata.json
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const { version, repository } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const repo = repository.url.replace(/\.git$/, '');
const notesFile = process.argv[2];
const markdown = notesFile ? readFileSync(notesFile, 'utf8') : '';

// AMO shows release notes as plain text: drop Markdown markup, keep the lists.
const plain = markdown
  .replace(/^#+\s*/gm, '')
  .replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .trim();

// The quoted text ("> ...") that follows a marker in docs/STORE-LISTING.md.
const listing = readFileSync(new URL('docs/STORE-LISTING.md', root), 'utf8').replace(/\r\n/g, '\n');
function quoted(marker) {
  const at = listing.indexOf(marker);
  const text = at < 0 ? '' : listing.slice(at + marker.length).match(/(?:^>.*\n?)+/m)?.[0].replace(/^> ?/gm, '').trim();
  if (!text) throw new Error(`docs/STORE-LISTING.md has no quoted text after "${marker}"`);
  return text;
}
const summary = quoted("AMO's summary is separate from the manifest");
if (summary.length > 250) throw new Error(`The AMO summary has ${summary.length} characters (at most 250)`);
const site = 'https://bl4ckz375u.github.io/loot-magpie/';

const metadata = {
  slug: 'loot-magpie',
  name: { 'en-US': JSON.parse(readFileSync(new URL('src/_locales/en/messages.json', root), 'utf8')).extName.message },
  summary: { 'en-US': summary },
  description: { 'en-US': quoted('## Long description') },
  homepage: { 'en-US': site },
  support_url: { 'en-US': `${site}#support` },
  categories: ['games-entertainment'],
  tags: ['privacy'],
  version: {
    license: 'MIT',
    release_notes: { 'en-US': plain.slice(0, 3000) || `Version ${version}.` },
    // For the reviewer only (not shown to users).
    approval_notes: [
      `Source: ${repo}/tree/v${version}`,
      'The code is not bundled, minified or transpiled: the submitted files are the files in src/, copied as they are by tools/build.mjs, which also writes the manifest.',
      'Build: Node 22, "npm ci && npm run build", output in dist/firefox.',
      'What it does: lists free giveaways on game stores and claims them in the user\'s own logged-in session. Store scripts run only in tabs the extension itself opened for a claim. Nothing is sent anywhere but the stores themselves; see PRIVACY.md.',
    ].join('\n'),
  },
};
process.stdout.write(JSON.stringify(metadata, null, 2) + '\n');
