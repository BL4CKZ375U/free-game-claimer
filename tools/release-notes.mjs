// Prints the CHANGELOG.md section for a version (default: package.json's), for a
// GitHub release body. Usage: node tools/release-notes.mjs [version]
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const version = process.argv[2] || JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version;
const log = readFileSync(new URL('CHANGELOG.md', root), 'utf8');
const esc = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const m = log.match(new RegExp(`^## \\[${esc}\\][^\\n]*\\n([\\s\\S]*?)(?=^## \\[|(?![\\s\\S]))`, 'm'));
if (!m) {
  console.error(`CHANGELOG.md has no section for ${version}`);
  process.exit(1);
}
process.stdout.write(m[1].trim() + '\n');
