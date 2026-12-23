// Writes the per-version details sent to addons.mozilla.org with a release (see
// .github/workflows/release.yml). Only version fields: the add-on's listing (name,
// summary, description, screenshots) is edited on addons.mozilla.org and left alone.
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

const metadata = {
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
