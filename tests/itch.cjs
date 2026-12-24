// itch.io's lists, read from synthetic pages, and which itch.io addresses are allowed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

(async () => {
  const { parseItchSales, parseItchSalePage, withSale, isItchGameUrl } = await import('../src/stores/itch.js');
  const items = parseItchSales(fixture('itch-sales.html'));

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

  const html = fixture('itch-sale.html');
  const sale = parseItchSalePage(html);
  assert.deepEqual(sale, {
    rate: 100,
    endDate: '2027-01-05T18:00:00.000Z',
    game: { id: '101', price: 0, normalPrice: 499 },
  });
  assert.equal(parseItchSalePage('<html>404</html>'), null);

  const during = Date.parse('2027-01-01T00:00:00Z');
  const [item] = items;
  assert.equal(withSale(item, sale, during).endDate, '2027-01-05T18:00:00.000Z');
  assert.equal(withSale(item, null, during), item, 'an unreadable sale page changes nothing');
  assert.equal(withSale(item, sale, Date.parse('2027-02-01T00:00:00Z')), null, 'an ended sale is dropped');
  const changed = (from, to) => withSale(item, parseItchSalePage(html.replace(from, to)), during);
  assert.equal(changed('100%', '50%'), null, 'a lower discount is dropped');
  assert.equal(changed('actual_price&quot;:0', 'actual_price&quot;:99'), null, 'a price above 0 is dropped');
  assert.equal(changed('min_price&quot;:499', 'min_price&quot;:0'), null, 'an always-free game is dropped');

  for (const bad of ['http://a.itch.io/x', 'https://itch.io/x', 'https://a.itch.io/', 'https://a.itch.io/x/purchase', 'https://a.b.itch.io/x', 'https://a.itch.io@example.com/x', 'javascript:alert(1)']) {
    assert.equal(isItchGameUrl(bad), false, bad);
  }

  // Creators' sites: allowed for itch.io's claim tabs only, never for the background's requests.
  const { isStoreUrl } = await import('../src/shared/constants.js');
  assert.equal(isStoreUrl('https://paper-owl.itch.io/lantern-bay', 'itch'), true);
  assert.equal(isStoreUrl('https://itch.io/sales', 'itch'), true);
  assert.equal(isStoreUrl('https://itch.io/sales'), true);
  assert.equal(isStoreUrl('https://paper-owl.itch.io/lantern-bay'), false, 'no background requests to creators');
  assert.equal(isStoreUrl('https://paper-owl.itch.io/lantern-bay', 'gog'), false, "not another store's");
  for (const bad of ['https://a.b.itch.io/x', 'https://evilitch.io/x', 'https://a.itch.io.example.com/x', 'http://a.itch.io/x', 'https://.itch.io/x']) {
    assert.equal(isStoreUrl(bad, 'itch'), false, bad);
  }

  console.log('itch.io: PASS');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
