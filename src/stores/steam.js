// Steam: free-to-keep games and DLC from the store search, checked against your library.
import { request, fetchJson, decode, attr } from './http.js';

// Content descriptor ids for nudity / sexual content.
const STEAM_ADULT_DESCRIPTORS = [1, 3, 4];

// Store item types (EStoreAppType) as the names appdetails uses.
const STEAM_APP_TYPES = { 0: 'game', 1: 'demo', 2: 'mod', 3: 'movie', 4: 'dlc', 5: 'guide', 6: 'software', 7: 'video', 11: 'music', 13: 'tool' };
const STEAM_ITEMS_BATCH = 50;

/**
 * Details, reviews, content descriptors, the AI disclosure and the free-to-keep offer for
 * many apps in one call (IStoreBrowseService). Keyed by appid.
 * (store.steampowered.com/appreviews now redirects to the store front, so reviews come from here.)
 */
async function steamStoreItems(appids, { aiNotes }) {
  const map = new Map();
  for (let i = 0; i < appids.length; i += STEAM_ITEMS_BATCH) {
    const input = {
      ids: appids.slice(i, i + STEAM_ITEMS_BATCH).map((appid) => ({ appid: Number(appid) })),
      context: { language: 'english', country_code: 'US' },
      data_request: { include_basic_info: true, include_assets: true, include_reviews: true, include_extra_details: !!aiNotes },
    };
    const json = await fetchJson(
      `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`
    );
    const list = json?.response?.store_items;
    if (!Array.isArray(list)) throw new Error('unexpected answer');
    for (const it of list) if (it?.success === 1 && it.appid) map.set(String(it.appid), it);
  }
  return map;
}

function steamHeaderImage(assets) {
  const file = assets?.header;
  const format = assets?.asset_url_format;
  if (typeof file !== 'string' || typeof format !== 'string' || !format.includes('${FILENAME}')) return '';
  return `https://shared.akamai.steamstatic.com/store_item_assets/${format.replace('${FILENAME}', file)}`;
}

// Fallbacks for when the batch call fails.
async function steamReviews(appid) {
  try {
    const res = await request(
      `https://store.steampowered.com/appreviews/${appid}?json=1&language=all&purchase_type=all&num_per_page=0`
    );
    if (res.redirected) return null; // sent to the store front: endpoint unavailable
    const s = (await res.json())?.query_summary;
    if (!s) return null;
    const total = s.total_reviews || 0;
    return { total, positive: total ? Math.round((s.total_positive / total) * 100) : 0, desc: s.review_score_desc || '' };
  } catch {
    return null;
  }
}

async function steamDetails(appid) {
  try {
    const json = await fetchJson(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=english`);
    return json?.[appid]?.success ? json[appid].data : null;
  } catch {
    return null;
  }
}

export async function steamOwnedApps() {
  try {
    const json = await fetchJson(`https://store.steampowered.com/dynamicstore/userdata/?t=${Date.now()}`, { withCookies: true });
    return Array.isArray(json?.rgOwnedApps) && json.rgOwnedApps.length ? new Set(json.rgOwnedApps) : null;
  } catch {
    return null;
  }
}

const parseIdList = (s) => {
  try {
    const v = JSON.parse(decode(s || ''));
    return Array.isArray(v) ? v.map(Number) : null;
  } catch {
    return null;
  }
};

/** Fills in an item from its IStoreBrowseService entry. */
function applySteamStoreItem(item, it) {
  // Prices here are US ones, while the search used the visitor's region, so a paid US price
  // doesn't drop the game (its claim page checks the price anyway); it only gives the end date.
  const offer = it.best_purchase_option;
  if (offer?.is_free_to_keep && offer.free_to_keep_ends > 0) item.endDate = new Date(offer.free_to_keep_ends * 1000).toISOString();
  item.image = steamHeaderImage(it.assets) || item.image;
  item.description = decode(it.basic_info?.short_description || '');
  if (STEAM_APP_TYPES[it.type]) item.type = STEAM_APP_TYPES[it.type];
  if (Array.isArray(it.content_descriptorids)) {
    item.descIds = [...new Set([...item.descIds, ...it.content_descriptorids.map(Number)])];
  }
  const s = it.reviews?.summary_filtered;
  item.reviews = s
    ? { total: s.review_count || 0, positive: s.percent_positive || 0, desc: s.review_score_label || '' }
    : { total: 0, positive: 0, desc: '' }; // no reviews yet
  if (it.extra_details) {
    const notes = it.extra_details.content_survey_ai_notes;
    item.usesAi = typeof notes === 'string' && notes.trim() !== '';
  }
}

export async function discoverSteam(settings) {
  const params = new URLSearchParams({
    query: '', start: '0', count: '50', maxprice: 'free', specials: '1', infinite: '1', l: 'english', ndl: '1',
  });
  if (!settings.steamIncludeDlc) params.set('category1', '998'); // games only
  const json = await fetchJson(`https://store.steampowered.com/search/results/?${params}`);
  const rows = (json?.results_html || '').split(/<a\s/).slice(1);
  const owned = await steamOwnedApps();
  const errors = [];
  const items = [];

  for (const row of rows) {
    const tag = '<a ' + row.slice(0, row.indexOf('>') + 1);
    const appid = attr(tag, 'data-ds-appid');
    const href = attr(tag, 'href') || '';
    if (!appid || !/^\d+$/.test(appid) || !/\/app\//.test(href)) continue; // skip bundles / packages
    // A free package can list a game that is itself still paid (e.g. a bundle containing it).
    const price = row.match(/data-price-final="(\d+)"/)?.[1];
    if (price && price !== '0') continue;

    const title = decode(row.match(/<span class="title">([\s\S]*?)<\/span>/)?.[1] || `App ${appid}`);
    const smallImg = attr(row.match(/<img[^>]*>/)?.[0] || '', 'src') || '';
    const tagIds = parseIdList(attr(tag, 'data-ds-tagids'));
    const descIds = parseIdList(attr(tag, 'data-ds-descids')) || [];

    items.push({
      key: `steam:${appid}`,
      store: 'steam',
      id: appid,
      appid,
      title,
      url: `https://store.steampowered.com/app/${appid}/`,
      image: smallImg,
      description: '',
      endDate: null,
      status: owned?.has(Number(appid)) ? 'owned' : 'available',
      tagIds,
      descIds,
    });
  }

  let storeItems = null;
  if (items.length) {
    try {
      storeItems = await steamStoreItems(items.map((i) => i.appid), { aiNotes: settings.steamSkipAi });
    } catch (e) {
      errors.push(`game details lookup: ${e.message}${settings.steamSkipAi ? ' (AI filter not applied)' : ''}`);
    }
  }
  await Promise.all(
    items.map(async (item) => {
      const it = storeItems?.get(item.appid);
      if (it) {
        applySteamStoreItem(item, it);
        return;
      }
      // Fallback, one app at a time.
      const [details, reviews] = await Promise.all([steamDetails(item.appid), steamReviews(item.appid)]);
      if (details) {
        item.image = details.header_image || item.image;
        item.description = decode(details.short_description || '');
        item.type = details.type;
        if (!item.descIds.length && Array.isArray(details.content_descriptors?.ids)) {
          item.descIds = details.content_descriptors.ids.map(Number);
        }
      }
      item.reviews = reviews;
    })
  );

  const minPos = Number(settings.steamMinPositive) || 0;
  const minCount = Number(settings.steamMinReviews) || 0;
  for (const item of items) {
    if (item.status !== 'available') continue;
    const r = item.reviews;
    const skip = (note) => {
      item.status = 'filtered';
      item.note = note;
    };
    if (settings.steamSkipMature && item.descIds.some((d) => STEAM_ADULT_DESCRIPTORS.includes(d))) skip('Adult content');
    else if (settings.steamSkipAi && item.usesAi === true) skip('Uses generative AI');
    else if ((minPos || minCount) && !r) skip('Review score unavailable');
    else if (minCount && r.total < minCount) skip(`Only ${r.total} reviews`);
    else if (minPos && r.positive < minPos) skip(`${r.positive}% positive`);
  }
  for (const item of items) delete item.usesAi;
  return { items: items.filter((i) => !(i.type && i.type !== 'game' && !settings.steamIncludeDlc)), errors };
}
