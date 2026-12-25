// Fails when a translation in src/_locales would break the store listing or the popup:
// - a locale lacks a message English has, or the manifest uses a message English lacks;
// - a description is over 132 characters: the Chrome Web Store refuses the upload;
// - a description names a store: the Chrome Web Store rejected 2.0.0 for store names.
// - a message has other $1, $2… than the English one, or a plural form the language needs is missing;
// - the code uses a message English lacks, or English has one that nothing uses;
// - src/shared/i18n.js translates a saved message that no store module or page script writes any more.
// Needs a build first (npm run build). Usage: node tests/locales.cjs [locales folder]
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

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

(async () => {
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
const PLURAL = /^(.+)_(zero|one|two|few|many|other)$/;
const plurals = new Set(Object.keys(en).filter((k) => k.endsWith('_other')).map((k) => k.slice(0, -6)));
const isPlural = (key) => plurals.has(key.match(PLURAL)?.[1]);
const values = (text) => [...new Set(text.match(/\$\d/g) || [])].sort().join(' ');
/** The plural forms a language uses for whole numbers up to 200. */
const forms = (lang) => new Set(Array.from({ length: 201 }, (_, n) => new Intl.PluralRules(lang.replace('_', '-')).select(n)));
const langs = [...new Set([...LANGUAGES, ...fs.readdirSync(DIR)])];
for (const lang of langs) {
  const messages = read(lang);
  const wanted = new Set(['extName', 'extDescription', ...Object.keys(en).filter((k) => !isPlural(k))]);
  for (const p of plurals) for (const form of [...forms(lang), 'other']) wanted.add(`${p}_${form}`);
  for (const key of wanted) if (!messages[key]?.message?.trim()) fail(`${lang}: no message for "${key}"`);
  for (const [key, { message }] of Object.entries(messages)) {
    if (!wanted.has(key)) fail(`${lang}: "${key}" isn't used in this language`);
    const base = isPlural(key) ? `${key.match(PLURAL)[1]}_other` : key;
    // "One game" may leave out the number.
    const optional = /_(zero|one|two)$/.test(key) && isPlural(key);
    const [got, need] = [values(message), values(en[base]?.message || '')];
    if (got !== need && !(optional && got === need.replace(/\$1 ?/, ''))) fail(`${lang}: "${key}" has "${got}", English has "${need}"`);
    if (/\$(?!\d)/.test(message)) fail(`${lang}: "${key}" has a stray $`);
  }
  if (messages.langTag?.message !== lang.replace('_', '-')) fail(`${lang}: langTag must be "${lang.replace('_', '-')}"`);
  const description = messages.extDescription?.message || '';
  if (description.length > MAX_DESCRIPTION) fail(`${lang}: the description has ${description.length} characters (at most ${MAX_DESCRIPTION})`);
  const brand = description.match(brandRe);
  if (brand) fail(`${lang}: the description names a store: "${brand[1]}"`);
  if (messages.extName?.message && messages.extName.message !== 'Loot Magpie: Free PC Game Claimer') fail(`${lang}: the name must stay "Loot Magpie: Free PC Game Claimer"`);
}

// Every message is used, and every message used exists.
const files = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(js|html)$/.test(f));
const code = Object.fromEntries(files.map((f) => [f.replaceAll('\\', '/'), fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')]));
const all = Object.values(code).join('\n');
for (const [, key] of all.matchAll(/(?<![\w.])t\('(\w+)'|data-i18n(?:-\w+)?="(\w+)"/g)) if (key && !en[key]) fail(`the code uses "${key}", which English lacks`);
for (const [, key] of all.matchAll(/data-i18n(?:-\w+)?="(\w+)"/g)) if (!en[key]) fail(`the popup uses "${key}", which English lacks`);
for (const [, key] of all.matchAll(/(?<![\w.])tn\('(\w+)'/g)) if (!plurals.has(key)) fail(`the code uses the plural "${key}", which English lacks`);
for (const key of Object.keys(en)) {
  const name = isPlural(key) ? key.match(PLURAL)[1] : key;
  if (/^(ext(Name|Description)|every_\w+)$/.test(key)) continue; // the manifest; `every_${interval}`
  if (!all.includes(`'${name}'`) && !all.includes(`"${name}"`)) fail(`nothing uses "${name}"`);
}
const { INTERVALS } = await import(pathToFileURL(path.join(ROOT, 'src/shared/constants.js')).href);
for (const k of Object.keys(INTERVALS)) if (!en[`every_${k}`]) fail(`no message for the interval "${k}"`);

// Saved messages are matched by their English text, so that text must still be written somewhere.
const table = code['shared/i18n.js'].slice(code['shared/i18n.js'].indexOf('STORED_TEXTS = ['), code['shared/i18n.js'].indexOf('];'));
const writers = Object.entries(code).filter(([f]) => f === 'background.js' || /^(content|stores|background)\//.test(f)).map(([, text]) => text).join('\n');
let rows = 0;
for (const [, single, double, re, key] of table.matchAll(/^ {2}\[(?:'(.+)'|"(.+)"|\/\^(.+)\/), '(\w+)'\],$/gm)) {
  rows++;
  const text = single || double || re.split('(')[0].replace(/\\$/, '').trim();
  if (!writers.includes(text)) fail(`nothing writes "${text}" any more (${key})`);
}
if (rows !== table.split('\n').filter((l) => l.startsWith('  [')).length) fail('the table of saved messages has a line this test cannot read');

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
})();
