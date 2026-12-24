// "Other stores": which of GamerPower's giveaways are listed. Made-up answer, no network.
const assert = require('node:assert/strict');

const g = (id, title, platforms, more = {}) => ({
  id, title: `${title} Giveaway`, platforms, type: 'Game', status: 'Active', end_date: 'N/A', description: 'A game.', instructions: '',
  open_giveaway_url: `https://www.gamerpower.com/open/${id}`, image: 'https://www.gamerpower.com/i.jpg', ...more,
});
const LIST = [
  g(1, 'Storm Fin (Rift)', 'VR'),
  g(2, 'Dark Field (Mobile)', 'Epic Games Store, Android, iOS', { end_date: '2030-01-05 23:59:00' }),
  g(3, 'Lantern Keeper (IndieGala)', 'PC, DRM-Free'),
  g(4, 'Dwarf Realm (Steam) Key', 'PC, Steam, VR'),
  g(5, 'Paper Owl (Humble Bundle)', 'PC, Steam'),
  g(6, 'A Humble Beginning', 'PC, Steam'),
  g(7, 'Weekly Thing (Epic Games)', 'PC, Epic Games Store'),
  g(8, 'Old Castle', 'Playstation 4, Playstation 5, Xbox One'),
  g(9, 'Ended Thing', 'VR', { status: 'Expired' }),
  g(10, 'Sea Fort', 'PC, Ubisoft Connect'),
];

(async () => {
  let asked = [];
  let answer = LIST;
  globalThis.fetch = /** @type {any} */ (async (url, init) => {
    asked.push([String(url), init.credentials]);
    return new Response(JSON.stringify(answer), { status: 200 });
  });
  const { discoverOther } = await import('../src/stores/other.js');
  const { DEFAULT_SETTINGS, OTHER_PLATFORMS } = await import('../src/shared/constants.js');
  const all = Object.fromEntries(Object.keys(OTHER_PLATFORMS).map((p) => [p, true]));
  assert.deepEqual(Object.keys(DEFAULT_SETTINGS.otherPlatforms).sort(), Object.keys(OTHER_PLATFORMS).sort(), 'every platform has a default');
  const ids = async (settings) => (await discoverOther({ ...DEFAULT_SETTINGS, ...settings })).items.map((i) => i.id).join();

  assert.equal(await ids({}), '1,5,10', 'defaults: VR, Humble Bundle and Ubisoft');
  assert.deepEqual(asked, [['https://www.gamerpower.com/api/giveaways?type=game&sort-by=date', 'omit']], 'one request, no cookies');
  assert.equal(await ids({ otherPlatforms: all }), '1,2,3,5,8,10', 'never key drops, ended ones, or stores with their own list');
  assert.equal(await ids({ otherPlatforms: all, epicMobileIos: true, stores: { epic: true, indiegala: true } }), '1,5,8,10', 'not repeated from Epic mobile and IndieGala');
  const { items } = await discoverOther({ ...DEFAULT_SETTINGS, otherPlatforms: all });
  assert.deepEqual([items[0].title, items[0].note, items[0].endDate, items[0].status], ['Storm Fin', 'Meta Quest & VR', null, 'manual']);
  assert.deepEqual([items[1].note, items[1].endDate], ['Android, iOS', '2030-01-05T23:59:00.000Z']);

  asked = [];
  assert.equal(await ids({ otherPlatforms: {} }), '', 'nothing picked');
  assert.equal(asked.length, 0, 'and nothing asked');
  answer = /** @type {any} */ ({ status: 0, status_message: 'No active giveaways available at the moment' });
  assert.equal(await ids({}), '', 'no giveaways is a valid answer');
  console.log('Other stores: PASS');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
