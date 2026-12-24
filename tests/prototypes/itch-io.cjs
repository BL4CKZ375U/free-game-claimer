// Tests the itch.io prototype on synthetic pages. Not part of `npm test`; run it directly:
//   node tests/prototypes/itch-io.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const fixture = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');

(async () => {
  const { parseItchSales, parseItchSalePage, withSaleDetails, isItchGameUrl } = await import('../../tools/prototypes/itch-io.mjs');
  const items = parseItchSales(fixture('itch-sales.fixture.html'));

  assert.deepEqual(items.map((i) => i.id), ['101', '102'], 'only paid games at 100% off, on itch.io');
  assert.deepEqual(items[0], {
    key: 'itch:101',
    store: 'itch',
    id: '101',
    productId: '101',
    title: "Lantern Bay & the Owl's Tale",
    url: 'https://paper-owl.itch.io/lantern-bay',
    image: 'https://img.itch.zone/AAA=/315x250%23c/one.png',
    description: 'Row home.',
    endDate: null,
    status: 'available',
    note: '100% off sale',
    saleId: '9001',
    saleUrl: 'https://itch.io/s/9001/winter-sale',
  });
  assert.deepEqual(parseItchSales('<html>changed</html>'), []);

  const html = fixture('itch-sale.fixture.html');
  const sale = parseItchSalePage(html);
  assert.deepEqual(sale, {
    rate: 100,
    endDate: '2027-01-05T18:00:00.000Z',
    gameIds: ['101'],
    game: { id: '101', price: 0, normalPrice: 499 },
  });
  assert.equal(parseItchSalePage('<html>404</html>'), null);

  const during = Date.parse('2027-01-01T00:00:00Z');
  const ids = (list) => list.map((i) => i.id);
  const [done, untouched] = withSaleDetails(items, '9001', sale, during);
  assert.equal(done.endDate, '2027-01-05T18:00:00.000Z');
  assert.equal(untouched, items[1], 'other sales are left alone');
  assert.deepEqual(ids(withSaleDetails(items, '9001', sale, Date.parse('2027-02-01T00:00:00Z'))), ['102'], 'an ended sale is dropped');
  assert.deepEqual(ids(withSaleDetails(items, '9001', null, during)), ['102'], 'an unreadable sale page is dropped');
  const changed = (from, to) => ids(withSaleDetails(items, '9001', parseItchSalePage(html.replace(from, to)), during));
  assert.deepEqual(changed('100%', '50%'), ['102'], 'a lower discount is dropped');
  assert.deepEqual(changed('actual_price&quot;:0', 'actual_price&quot;:99'), ['102'], 'a price above 0 is dropped');
  assert.deepEqual(changed('min_price&quot;:499', 'min_price&quot;:0'), ['102'], 'an always-free game is dropped');

  for (const bad of ['http://a.itch.io/x', 'https://itch.io/x', 'https://a.itch.io/', 'https://a.itch.io/x/purchase', 'https://a.b.itch.io/x', 'https://a.itch.io@example.com/x', 'javascript:alert(1)']) {
    assert.equal(isItchGameUrl(bad), false, bad);
  }
  console.log('itch.io prototype: all checks passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
