// Fails when a translation in src/_locales would break the store listing:
// - a locale lacks a message English has, or the manifest uses a message English lacks;
// - a description is over 132 characters: the Chrome Web Store refuses the upload;
// - a description names a store: the Chrome Web Store rejected 2.0.0 for store names.
// Needs a build first (npm run build). Usage: node tests/locales.cjs [locales folder]
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'src', '_locales');
const MAX_DESCRIPTION = 132;
const LANGUAGES = ['en', 'de', 'fr', 'es', 'it', 'pt_BR', 'pl', 'ru', 'tr', 'ja', 'ko', 'zh_CN', 'ar'];
// "Prime" alone is an ordinary word in some languages, so only the full name counts.
const BRANDS = [
  'Epic', 'Steam', 'Valve', 'GOG', 'IndieGala', 'Prime Gaming', 'Amazon', 'Fab', 'Unreal', 'Ubisoft',
  'itch', 'Battle.net', 'Blizzard', 'Humble', 'GamerPower', 'Xbox', 'PlayStation', 'Nintendo',
];
// Whole words only ("fabuleux" is fine). Only Latin letters count as part of the word, so a
// name directly followed by Japanese or Chinese text is still found.
const brandRe = new RegExp(`(?<!\\p{Script=Latin})(${BRANDS.map((b) => b.replace('.', '\\.')).join('|')})(?!\\p{Script=Latin})`, 'iu');

let failed = 0;
const fail = (text) => {
  failed++;
  console.log(`FAIL  ${text}`);
};

function read(lang) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, lang, 'messages.json'), 'utf8'));
  } catch (e) {
    fail(`${lang}: messages.json can't be read: ${e.message}`);
    return {};
  }
}

const en = read('en');
const langs = [...new Set([...LANGUAGES, ...fs.readdirSync(DIR)])];
for (const lang of langs) {
  const messages = read(lang);
  for (const key of new Set(['extName', 'extDescription', ...Object.keys(en)])) {
    if (!messages[key]?.message?.trim()) fail(`${lang}: no message for "${key}"`);
  }
  const description = messages.extDescription?.message || '';
  if (description.length > MAX_DESCRIPTION) fail(`${lang}: the description has ${description.length} characters (at most ${MAX_DESCRIPTION})`);
  const brand = description.match(brandRe);
  if (brand) fail(`${lang}: the description names a store: "${brand[1]}"`);
  if (messages.extName?.message && messages.extName.message !== 'Free Game Claimer') fail(`${lang}: the name must stay "Free Game Claimer"`);
}

// Both builds must take their name and description from messages that exist.
for (const browser of ['chrome', 'firefox']) {
  const dist = path.join(ROOT, 'dist', browser);
  const text = fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8');
  const m = JSON.parse(text);
  if (m.default_locale !== 'en') fail(`${browser}: default_locale is not "en"`);
  if (m.name !== '__MSG_extName__' || m.description !== '__MSG_extDescription__') fail(`${browser}: the name or description isn't translated`);
  for (const [, key] of text.matchAll(/__MSG_(\w+?)__/g)) if (!en[key]) fail(`${browser}: the manifest uses "${key}", which English lacks`);
  for (const lang of langs) if (!fs.existsSync(path.join(dist, '_locales', lang, 'messages.json'))) fail(`${browser}: the build lacks the ${lang} messages`);
}
console.log(failed ? `locales: ${failed} problem(s). See tests/locales.cjs.` : `locales: PASS (${langs.length} languages)`);
process.exit(failed ? 1 : 0);
