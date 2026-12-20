// Finds free games for each store. Runs in the background script.
// Wherever a store has a public endpoint (or embeds its data in a page), it's read
// directly so no tab has to open. Stores that render offers only client-side are
// scanned in a claim tab instead (returned as `scan`).
import { OTHER_PLATFORMS, isStoreUrl, safeLink, safeImage } from './shared/constants.js';

const TIMEOUT_MS = 30_000;

const decode = (s = '') =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

// Every request goes to a store host over https, and carries no cookies unless the
// caller asks for them (only to read the signed-in user's own library on that store).
async function request(url, { withCookies = false, ...init } = {}) {
  if (!isStoreUrl(url)) throw new Error(`Blocked a request outside the store sites: ${String(url).slice(0, 80)}`);
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    referrerPolicy: 'no-referrer',
    ...init,
    credentials: withCookies ? 'include' : 'omit',
  });
  if (!res.ok) {
    const err = new Error(`${new URL(url).host} answered HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res;
}
const fetchJson = async (url, init) => (await request(url, init)).json();
const fetchText = async (url, init) => (await request(url, init)).text();

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1] ?? null;

/* ------------------------------------------------------------------ Epic */

const EPIC_MOBILE_SLUG = /-(?:android|ios)-[0-9a-f]{6}$/i;

function epicSlug(el) {
  const fromMappings = (list) => (list || []).find((m) => m.pageType === 'productHome')?.pageSlug;
  return (
    fromMappings(el.catalogNs?.mappings) ||
    fromMappings(el.offerMappings) ||
    (el.productSlug && el.productSlug !== '[]' ? el.productSlug.replace(/\/home$/, '') : '') ||
    (el.urlSlug && !/^[0-9a-f]{32}$/.test(el.urlSlug) ? el.urlSlug : '')
  );
}

function epicImage(el) {
  return (
    ['OfferImageWide', 'DieselStoreFrontWide', 'Thumbnail', 'OfferImageTall']
      .map((t) => el.keyImages?.find((k) => k.type === t)?.url)
      .find(Boolean) || ''
  );
}

function epicItem(el, slug, extra) {
  const isBundle = el.offerType === 'BUNDLE' || (el.categories || []).some((c) => c.path === 'bundles');
  return {
    key: `epic:${slug}`,
    store: 'epic',
    id: slug,
    title: el.title,
    url: `https://store.epicgames.com/en-US/${isBundle ? 'bundles' : 'p'}/${slug}`,
    image: epicImage(el),
    description: el.description && el.description !== el.title ? el.description : '',
    status: 'available',
    ...extra,
  };
}

async function epicWeekly() {
  const url =
    'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US';
  const json = await fetchJson(url);
  const elements = json?.data?.Catalog?.searchStore?.elements || [];
  const now = Date.now();
  const items = [];

  for (const el of elements) {
    const freeOffer = (groups) =>
      (groups || [])
        .flatMap((g) => g.promotionalOffers || [])
        .find((o) => o?.discountSetting?.discountPercentage === 0);
    const current = freeOffer(el.promotions?.promotionalOffers);
    const upcoming = freeOffer(el.promotions?.upcomingPromotionalOffers);
    if (!current && !upcoming) continue;
    if (/mystery game/i.test(el.title || '')) continue;
    const slug = epicSlug(el);
    if (!slug || EPIC_MOBILE_SLUG.test(slug)) continue;

    const freeNow =
      !!current &&
      el.price?.totalPrice?.discountPrice === 0 &&
      Date.parse(current.startDate) <= now &&
      Date.parse(current.endDate) > now;
    if (!freeNow && !upcoming) continue;
    const offer = freeNow ? current : upcoming;
    items.push(
      epicItem(el, slug, {
        startDate: offer.startDate,
        endDate: offer.endDate,
        status: freeNow ? 'available' : 'upcoming',
        kind: 'weekly',
      })
    );
  }
  return items;
}

// Publishers' own 100%-off sales show only in the store search, not the weekly feed.
const EPIC_SALES_QUERY = `query freeSales($count: Int, $start: Int, $country: String!) {
  Catalog {
    searchStore(onSale: true, priceRange: "[0, 0]", count: $count, start: $start, sortBy: "currentPrice", sortDir: "ASC", country: $country) {
      elements {
        id namespace title description offerType productSlug urlSlug
        categories { path }
        offerMappings { pageSlug pageType }
        catalogNs { mappings(pageType: "productHome") { pageSlug pageType } }
        keyImages { type url }
        price(country: $country) { totalPrice { discountPrice originalPrice } lineOffers { appliedRules { endDate } } }
        promotions { promotionalOffers { promotionalOffers { startDate endDate discountSetting { discountPercentage } } } }
      }
      paging { count total }
    }
  }
}`;

async function epicSales() {
  const items = [];
  let start = 0;
  for (let page = 0; page < 5; page++) {
    const json = await fetchJson('https://store.epicgames.com/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: EPIC_SALES_QUERY, variables: { count: 40, start, country: 'US' } }),
    });
    const store = json?.data?.Catalog?.searchStore;
    if (!Array.isArray(store?.elements)) {
      throw new Error(`Epic store search: ${json?.errors?.[0]?.message || 'unexpected answer'}`);
    }
    for (const el of store.elements) {
      const total = el.price?.totalPrice;
      const slug = epicSlug(el);
      if (!['BASE_GAME', 'BUNDLE'].includes(el.offerType)) continue; // no add-ons / extras
      if (total?.discountPrice !== 0 || !(total?.originalPrice > 0)) continue; // must be a real -100%
      if (!slug || EPIC_MOBILE_SLUG.test(slug)) continue;
      const promo = el.promotions?.promotionalOffers?.[0]?.promotionalOffers?.[0];
      const end = promo?.endDate || el.price?.lineOffers?.[0]?.appliedRules?.[0]?.endDate || null;
      items.push(epicItem(el, slug, { endDate: end, kind: 'sale', note: '100% off sale' }));
    }
    start += store.elements.length;
    if (!store.elements.length || start >= (store.paging?.total ?? 0)) break;
  }
  return items;
}

// The weekly mobile giveaway (Android everywhere, iOS in the EU) lives only in the mobile store.
async function epicMobile(platform) {
  const params = new URLSearchParams({ count: '10', country: 'US', locale: 'en', platform, start: '0', store: 'EGS' });
  const json = await fetchJson(
    `https://egs-platform-service.store.epicgames.com/api/v2/public/discover/home?${params}`
  );
  const shelf = (json?.data || []).find((m) => m?.type === 'freeGame');
  if (!shelf) return [];
  const now = Date.now();
  const items = [];
  for (const offer of shelf.offers || []) {
    const c = offer?.content;
    const slug = c?.mapping?.slug;
    if (!slug || !c?.title) continue;
    const states = [...(c.purchase || [])].sort(
      (a, b) => Date.parse(a.purchaseStateEffectiveDate || 0) - Date.parse(b.purchaseStateEffectiveDate || 0)
    );
    const startedIdx = Math.max(states.filter((p) => Date.parse(p.purchaseStateEffectiveDate || 0) <= now).length - 1, 0);
    const current = states[startedIdx];
    if (current?.purchaseType !== 'Claim') continue;
    const end = current.discount?.discountEndDate || states[startedIdx + 1]?.purchaseStateEffectiveDate || null;
    const label = platform === 'ios' ? 'iOS' : 'Android';
    items.push({
      key: `epic:${slug}`,
      store: 'epic',
      id: slug,
      title: `${c.title} (${label})`,
      url: `https://store.epicgames.com/en-US/p/${slug}`,
      image: c.media?.card16x9?.imageSrc || c.media?.appIcon?.imageSrc || '',
      description: '',
      endDate: end,
      status: 'available',
      kind: 'mobile',
      note: `Mobile game · ${label}`,
    });
  }
  return items;
}

async function discoverEpic(settings) {
  const errors = [];
  const items = await epicWeekly();
  const optional = [];
  if (settings.epicSales) optional.push(['100%-off sales', epicSales()]);
  if (settings.epicMobileAndroid) optional.push(['Android giveaway', epicMobile('android')]);
  if (settings.epicMobileIos) optional.push(['iOS giveaway', epicMobile('ios')]);
  for (const [label, promise] of optional) {
    try {
      items.push(...(await promise));
    } catch (e) {
      errors.push(`${label}: ${e.message}`);
    }
  }
  return { items, errors };
}

/* ----------------------------------------------------------------- Steam */

// Content descriptor ids for nudity / sexual content.
const STEAM_ADULT_DESCRIPTORS = [1, 3, 4];

async function steamReviews(appid) {
  try {
    const json = await fetchJson(
      `https://store.steampowered.com/appreviews/${appid}?json=1&language=all&purchase_type=all&num_per_page=0`
    );
    const s = json?.query_summary;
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

async function steamOwnedApps() {
  try {
    const json = await fetchJson(`https://store.steampowered.com/dynamicstore/userdata/?t=${Date.now()}`, { withCookies: true });
    return Array.isArray(json?.rgOwnedApps) && json.rgOwnedApps.length ? new Set(json.rgOwnedApps) : null;
  } catch {
    return null;
  }
}

async function steamAiDisclosures(appids) {
  if (!appids.length) return new Map();
  const input = {
    ids: appids.map((appid) => ({ appid: Number(appid) })),
    context: { language: 'english', country_code: 'US' },
    data_request: { include_extra_details: true },
  };
  const json = await fetchJson(
    `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`
  );
  const map = new Map();
  for (const item of json?.response?.store_items || []) {
    if (item?.success !== 1 || !item.extra_details) continue;
    const notes = item.extra_details.content_survey_ai_notes;
    map.set(String(item.appid), typeof notes === 'string' && notes.trim() !== '');
  }
  return map;
}

const parseIdList = (s) => {
  try {
    const v = JSON.parse(decode(s || ''));
    return Array.isArray(v) ? v.map(Number) : null;
  } catch {
    return null;
  }
};

async function discoverSteam(settings) {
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
    if (!appid || /,/.test(appid) || !/\/app\//.test(href)) continue; // skip bundles / packages
    // A free package can list a game that is itself still paid (e.g. a bundle containing it).
    const price = row.match(/data-price-final="(\d+)"/)?.[1];
    if (price && price !== '0') continue;

    const title = decode(row.match(/<span class="title">([\s\S]*?)<\/span>/)?.[1] || `App ${appid}`);
    const smallImg = attr(row.match(/<img[^>]*>/)?.[0] || '', 'src') || '';
    const tagIds = parseIdList(attr(tag, 'data-ds-tagids'));
    const descIds = parseIdList(attr(tag, 'data-ds-descids')) || [];

    const item = {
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
    };
    items.push(item);
  }

  // Details and reviews only for what we may still claim.
  await Promise.all(
    items.map(async (item) => {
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

  let ai = new Map();
  if (settings.steamSkipAi) {
    try {
      ai = await steamAiDisclosures(items.filter((i) => i.status === 'available').map((i) => i.appid));
    } catch (e) {
      errors.push(`AI disclosure lookup: ${e.message}`);
    }
  }

  const minPos = Number(settings.steamMinPositive) || 0;
  const minCount = Number(settings.steamMinReviews) || 0;
  for (const item of items) {
    if (item.type && item.type !== 'game' && !settings.steamIncludeDlc) item.status = 'filtered';
    if (item.status !== 'available') continue;
    const r = item.reviews;
    const skip = (note) => {
      item.status = 'filtered';
      item.note = note;
    };
    if (settings.steamSkipMature && item.descIds.some((d) => STEAM_ADULT_DESCRIPTORS.includes(d))) skip('Adult content');
    else if (settings.steamSkipAi && ai.get(String(item.appid)) === true) skip('Uses generative AI');
    else if ((minPos || minCount) && !r) skip('Review score unavailable');
    else if (minCount && r.total < minCount) skip(`Only ${r.total} reviews`);
    else if (minPos && r.positive < minPos) skip(`${r.positive}% positive`);
  }
  return { items: items.filter((i) => !(i.type && i.type !== 'game' && !settings.steamIncludeDlc)), errors };
}

/* ------------------------------------------------------------------- GOG */

// The homepage embeds its sections as JSON; the giveaway section names the product.
export function parseGogGiveaway(html) {
  const raw = html.match(/<script id="gogcom-store-state" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  if (!raw) return { found: false };
  const state = JSON.parse(raw);
  const path = (k) => k.split('?')[0];
  let sections = null;
  for (const [k, v] of Object.entries(state)) {
    if (/\/v1\/pages\/[^/]+$/.test(path(k)) && Array.isArray(v?.body?.sections)) {
      sections = v.body.sections;
      break;
    }
  }
  if (!sections) return { found: false };
  const sectionId = sections.find((s) => s?.sectionType === 'GIVEAWAY_SECTION')?.sectionId;
  if (!sectionId) return { found: true, giveaway: null };
  const key = Object.keys(state).find((k) => path(k).endsWith(`/sections/${sectionId}`));
  const props = key ? state[key]?.body?.properties : null;
  const product = props?.product;
  if (!product) return { found: true, giveaway: null };
  const end = props.endDate && !Number.isNaN(Date.parse(props.endDate)) ? new Date(props.endDate).toISOString() : null;
  if (end && Date.parse(end) <= Date.now()) return { found: true, giveaway: null };
  const slug = product.slug || '';
  const title =
    product.title || slug.split(/[_-]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return {
    found: true,
    giveaway: {
      key: `gog:giveaway:${slug || title}`,
      store: 'gog',
      id: slug || title,
      productId: product.id ? String(product.id) : '',
      title,
      url: slug ? `https://www.gog.com/en/game/${slug}` : 'https://www.gog.com/en/',
      image: product.coverHorizontal || product.image || '',
      description: 'GOG giveaway',
      endDate: end,
      status: 'available',
      mode: 'giveaway',
    },
  };
}

async function discoverGog() {
  const items = [];
  const errors = [];
  let scan = null;

  try {
    const { found, giveaway } = parseGogGiveaway(await fetchText('https://www.gog.com/en/'));
    if (!found) {
      scan = { url: 'https://www.gog.com/en/', mode: 'scan' }; // page changed: let the tab look
    } else if (giveaway) {
      // /giveaway/status: 200 {isClaimed}, 404 = none running, 401 = signed out (or no cookies here).
      try {
        const res = await request('https://www.gog.com/giveaway/status', {
          withCookies: true,
          headers: { Accept: 'application/json' },
        });
        if ((await res.json().catch(() => ({})))?.isClaimed === true) giveaway.status = 'owned';
      } catch {}
      items.push(giveaway);
    }
  } catch (e) {
    errors.push(`homepage: ${e.message}`);
  }

  // Paid games that are temporarily 100% off.
  try {
    const params = new URLSearchParams({
      limit: '48', order: 'desc:trending', discounted: 'eq:true', price: 'between:0,0',
      productType: 'in:game,pack', page: '1', countryCode: 'US', locale: 'en-US', currencyCode: 'USD',
    });
    const json = await fetchJson(`https://catalog.gog.com/v1/catalog?${params}`);
    for (const p of json?.products || []) {
      const final = parseFloat(p.price?.finalMoney?.amount ?? 'NaN');
      const base = parseFloat(p.price?.baseMoney?.amount ?? '0');
      if (!(final === 0 && base > 0)) continue;
      if (items.some((i) => i.productId === String(p.id))) continue;
      items.push({
        key: `gog:${p.id}`,
        store: 'gog',
        id: String(p.id),
        productId: String(p.id),
        title: p.title,
        url: isStoreUrl(p.storeLink, 'gog') ? p.storeLink : `https://www.gog.com/en/game/${encodeURIComponent(p.slug || '')}`,
        image: p.coverHorizontal || p.coverVertical || '',
        description: (p.genres || []).map((g) => g.name).join(', '),
        endDate: null,
        status: 'available',
        mode: 'product',
        note: '100% off sale',
      });
    }
  } catch (e) {
    errors.push(`catalog: ${e.message}`);
  }
  return { items, scan, errors };
}

/* ------------------------------------------------------------- IndieGala */

export function parseIndieGalaFreebies(html) {
  const cards = html.split(/class="[^"]*products-col-inner/).slice(1);
  const items = [];
  for (const card of cards) {
    const aTag = card.match(/<a\b[^>]*\bfit-click\b[^>]*>/)?.[0] || '';
    const href = attr(aTag, 'href') || '';
    const title = decode(card.match(/class="[^"]*product-title[^"]*"[^>]*>([\s\S]*?)<\/[a-z0-9]+>/)?.[1] || '');
    const img = card.match(/data-img-src="([^"]+)"/)?.[1] || card.match(/<img[^>]+src="([^"]+)"/)?.[1] || '';
    const productId = img.match(/\/products\/([0-9a-f-]{36})\//i)?.[1] || '';
    let slug = '';
    try {
      slug = new URL(href, 'https://freebies.indiegala.com/').pathname.replace(/^\/+|\/+$/g, '');
    } catch {}
    if (!slug || slug.includes('/') || !title) continue;
    items.push({
      key: `indiegala:${slug}`,
      store: 'indiegala',
      id: slug,
      productId,
      title,
      url: `https://freebies.indiegala.com/${slug}`,
      image: img,
      description: '',
      endDate: null,
      status: 'available',
    });
  }
  return items;
}

async function discoverIndieGala() {
  try {
    const html = await fetchText('https://freebies.indiegala.com/');
    if (!/products-col-inner/.test(html)) {
      // Layout changed or blocked (e.g. a Cloudflare check): let a real tab look.
      return { items: [], scan: { url: 'https://freebies.indiegala.com/', mode: 'scan' } };
    }
    return { items: parseIndieGalaFreebies(html) };
  } catch (e) {
    return { items: [], scan: { url: 'https://freebies.indiegala.com/', mode: 'scan' }, errors: [e.message] };
  }
}

/* ----------------------------------------------------------- Prime / Fab */

function discoverPrime() {
  return { items: [], scan: { url: 'https://luna.amazon.com/claims/home', mode: 'scan' } };
}

function discoverFab() {
  return { items: [], scan: { url: 'https://www.fab.com/limited-time-free', mode: 'scan' } };
}

/* --------------------------------------------- Other stores (GamerPower) */
// List-only: giveaways on stores this extension can't claim on by itself.

async function discoverOther(settings) {
  const platforms = Object.keys(OTHER_PLATFORMS).filter((p) => settings.otherPlatforms?.[p]);
  if (!platforms.length) return { items: [] };
  const list = await fetchJson(
    `https://www.gamerpower.com/api/filter?platform=${platforms.join('.')}&type=game&sort-by=date`
  );
  if (!Array.isArray(list)) return { items: [] };
  const items = list
    .filter((g) => g?.title && (!g.status || /active/i.test(g.status)))
    .map((g) => {
      const end = g.end_date && g.end_date !== 'N/A' ? new Date(g.end_date.replace(' ', 'T') + 'Z') : null;
      const where = Object.entries(OTHER_PLATFORMS)
        .filter(([, label]) => new RegExp(label.replace('.', '\\.'), 'i').test(g.platforms || ''))
        .map(([, label]) => label);
      return {
        key: `other:${g.id}`,
        store: 'other',
        id: String(g.id),
        title: decode(g.title).replace(/\s*\([^)]*\)\s*giveaway$/i, '').replace(/\s*giveaway$/i, ''),
        // A third-party link: only ever opened by your click, never scripted.
        url: safeLink(g.open_giveaway_url) || safeLink(g.gamerpower_url) || 'https://www.gamerpower.com/giveaways',
        image: safeImage(g.image || g.thumbnail),
        description: decode(g.description || '').slice(0, 220),
        endDate: end && !Number.isNaN(end.getTime()) ? end.toISOString() : null,
        status: 'manual',
        note: where.join(', ') || g.platforms || '',
      };
    });
  return { items };
}

export const discover = {
  epic: discoverEpic,
  steam: discoverSteam,
  gog: discoverGog,
  indiegala: discoverIndieGala,
  prime: discoverPrime,
  fab: discoverFab,
  other: discoverOther,
};
