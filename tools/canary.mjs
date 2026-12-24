// Daily store check (.github/workflows/canary.yml): runs the extension's own store
// lookups against the live sites and fails when a store's answer no longer has the shape
// the extension expects, so a store change is noticed before users report it.
//
// Not part of `npm test`: it needs the real stores. Run it with `npm run canary`.
// Prime Gaming and Fab are read in a browser tab, which this can't do, so they aren't checked.
// A Cloudflare bot check or a refused connection is "inconclusive", not a failure: cloud
// machines are often blocked, and that says nothing about the extension.
import fs from 'node:fs';
import { discover } from '../src/stores.js';
import { DEFAULT_SETTINGS } from '../src/shared/constants.js';

const settings = {
  ...DEFAULT_SETTINGS,
  stores: Object.fromEntries(Object.keys(DEFAULT_SETTINGS.stores).map((k) => [k, true])),
};

const blocked = (msg) => /security check \(Cloudflare\)|HTTP 403|HTTP 429|fetch failed|aborted|timeout|ECONN|ENOTFOUND/i.test(msg);

// For each store: what a healthy answer looks like.
const CHECKS = {
  epic: { minItems: 1, why: 'Epic always has a weekly free game' },
  steam: { minItems: 0 },
  gog: { minItems: 0, noScan: true, why: "a scan request means GOG's homepage no longer has the giveaway section the extension reads" },
  indiegala: { minItems: 1, why: 'the freebies page always lists games' },
  itch: { minItems: 0 }, // fails by itself when the sales page lists nothing
  stove: { minItems: 0 },
  other: { minItems: 0 },
};

const rows = [];
let failed = 0;
let inconclusive = 0;

for (const [store, check] of Object.entries(CHECKS)) {
  let result = 'ok';
  let detail;
  try {
    const r = await discover[store](settings);
    const items = r?.items || [];
    const errors = r?.errors || [];
    const real = errors.filter((e) => !blocked(e));
    const sample = items.slice(0, 2).map((i) => i.title).join(', ');
    if (!Array.isArray(r?.items)) {
      result = 'FAIL';
      detail = 'the lookup returned no item list';
    } else if (real.length) {
      result = 'FAIL';
      detail = real.join('; ');
    } else if (check.noScan && r.scan) {
      result = 'FAIL';
      detail = check.why;
    } else if (items.length < check.minItems) {
      if (errors.length) {
        result = 'inconclusive';
        detail = errors.join('; ');
      } else {
        result = 'FAIL';
        detail = `found ${items.length} items, expected at least ${check.minItems} (${check.why})`;
      }
    } else {
      detail = `${items.length} found${sample ? `: ${sample}` : ''}${errors.length ? ` (skipped: ${errors.join('; ')})` : ''}`;
    }
  } catch (e) {
    const msg = String(e?.message || e);
    result = blocked(msg) ? 'inconclusive' : 'FAIL';
    detail = msg;
  }
  if (result === 'FAIL') failed++;
  if (result === 'inconclusive') inconclusive++;
  rows.push([store, result, detail.slice(0, 300)]);
  console.log(`${result.padEnd(12)} ${store.padEnd(10)} ${detail.slice(0, 300)}`);
}

const summary = [
  '## Daily store check',
  '',
  '| Store | Result | Details |',
  '|---|---|---|',
  ...rows.map(([s, r, d]) => `| ${s} | ${r === 'FAIL' ? '❌ FAIL' : r === 'ok' ? '✅ ok' : '⚠️ inconclusive'} | ${d.replace(/\|/g, '\\|')} |`),
  '',
  'Prime Gaming and Fab are read in a browser tab and are not checked here.',
].join('\n');
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);

console.log(failed ? `\n${failed} store(s) changed: see above.` : `\nAll checked stores look as expected${inconclusive ? ` (${inconclusive} inconclusive)` : ''}.`);
process.exit(failed ? 1 : 0);
