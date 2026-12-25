// STOVE's list, read from a made-up answer.
// The fixture is made up: same fields as a real answer, invented games.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const NOW = Date.parse('2030-01-10T00:00:00Z');
const load = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'stove-search.json'), 'utf8'));

(async () => {
  const { parseStove, stoveSearchUrl } = await import('../src/stores/stove.js');

  const items = parseStove(load(), { now: NOW });
  assert.deepEqual(items.map((i) => i.id), ['900001', '900002'], 'only paid base games that are free for a limited time');
  assert.deepEqual(items[0], {
    key: 'stove:900001',
    store: 'stove',
    id: '900001',
    title: 'Sample Quest',
    url: 'https://store.onstove.com/en/games/900001',
    image: 'https://images.example/900001.png',
    description: 'Made-up text for the test.',
    endDate: '2030-01-20T00:00:00.000Z',
    status: 'available',
    note: '100% off sale',
    saleId: String(load().value.contents.find((p) => p.product_no === 900001).amount.discount_period.start),
  });
  assert.equal(items[1].image, 'https://images.example/900002-square.png', 'falls back to the square image');

  const adult = load();
  for (const p of adult.value.contents) if (p.product_no === 900001) p.ratings = [{ rating: '19' }]; // it's in the answer twice
  assert.deepEqual(parseStove(adult, { now: NOW, skipAdult: true }).map((i) => i.id), ['900002'], '19+ games can be skipped');
  assert.equal(parseStove(adult, { now: NOW }).length, 2);

  assert.deepEqual(parseStove({ code: 0, value: { contents: [] } }, { now: NOW }), [], 'no offers is a valid answer');
  assert.throws(() => parseStove({ code: 97999, message: 'INTERNAL SERVER ERROR', value: {} }), /97999/);
  assert.throws(() => parseStove(null), /product list/);

  const url = new URL(stoveSearchUrl());
  assert.equal(url.host, 'api.onstove.com');
  assert.equal(url.searchParams.get('price.max'), '0');

  console.log('STOVE: PASS');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
