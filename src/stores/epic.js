// Epic Games Store: the weekly free games, 100%-off sales and the mobile freebies.
import { fetchJson } from './http.js';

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
    offer: { namespace: el.namespace, id: el.id }, // for markRegionLocked, which removes it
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
    // Holiday-sale mystery games: the title and page appear only when the game unlocks.
    // Shown as upcoming (with Epic's free-games page as the link); never claimed as such.
    if (/mystery game/i.test(el.title || '')) {
      if (upcoming && !current) {
        items.push({
          key: `epic:mystery-${upcoming.startDate}`,
          store: 'epic',
          id: `mystery-${upcoming.startDate}`,
          title: 'Mystery game',
          url: 'https://store.epicgames.com/en-US/free-games',
          image: epicImage(el),
          description: 'Epic reveals it when it unlocks.',
          status: 'upcoming',
          startDate: upcoming.startDate,
          endDate: upcoming.endDate,
          kind: 'weekly',
        });
      }
      continue;
    }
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

// Games Epic doesn't sell in the visitor's country: their page only says so after a claim
// tab has opened. Epic lists those countries per offer, and tells a visitor their own.
const OFFERS_PER_QUERY = 20;

async function offerRegions(offers) {
  const json = await fetchJson('https://store.epicgames.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: `query offerRegions(${offers.map((_, i) => `$n${i}: String!, $i${i}: String!`).join(', ')}) { Catalog { ${offers
        .map((_, i) => `o${i}: catalogOffer(namespace: $n${i}, id: $i${i}) { countriesBlacklist countriesWhitelist }`)
        .join(' ')} } }`,
      variables: Object.fromEntries(offers.flatMap((o, i) => [[`n${i}`, o.namespace], [`i${i}`, o.id]])),
    }),
  });
  const found = json?.data?.Catalog;
  if (!found) throw new Error(json?.errors?.[0]?.message || 'unexpected answer');
  return offers.map((_, i) => found[`o${i}`] || null);
}

const soldIn = (region, country) =>
  !region?.countriesBlacklist?.includes(country) &&
  (!region?.countriesWhitelist?.length || region.countriesWhitelist.includes(country));

/**
 * Marks the games not sold in the visitor's country. Only a clear answer marks one: if
 * either lookup fails, the claim goes ahead and the game's page decides, as before.
 * The country is used here and then dropped: never saved, logged or shown.
 * Returns why the check failed, for the activity log, or ''.
 */
async function markRegionLocked(items) {
  let problem = '';
  const checked = items.filter((i) => i.offer?.namespace && i.offer.id);
  try {
    const batches = [];
    for (let i = 0; i < checked.length; i += OFFERS_PER_QUERY) batches.push(checked.slice(i, i + OFFERS_PER_QUERY));
    const regions = (await Promise.all(batches.map((b) => offerRegions(b.map((i) => i.offer))))).flat();
    // Most games are sold everywhere: then there's no need to ask for the country.
    if (regions.some((r) => r?.countriesBlacklist?.length || r?.countriesWhitelist?.length)) {
      const country = (await fetchJson('https://www.epicgames.com/id/api/location'))?.country;
      if (!/^[A-Z]{2}$/.test(country)) throw new Error("Epic didn't say which country this is");
      checked.forEach((item, i) => {
        if (soldIn(regions[i], country)) return;
        item.regionLocked = true;
        item.note = 'Not sold in your region';
      });
    }
  } catch (e) {
    problem = e.message; // Not known: the game's page still says so in the claim tab.
  }
  for (const item of items) delete item.offer;
  return problem;
}

export async function discoverEpic(settings) {
  const errors = [];
  const items = await epicWeekly();
  const optional = [];
  if (settings.epicSales) optional.push(['100%-off sales', epicSales()]);
  if (settings.epicMobileAndroid) optional.push(['Android giveaway', epicMobile('android')]);
  if (settings.epicMobileIos) optional.push(['iOS giveaway', epicMobile('ios')]);
  // allSettled: the lookups run in parallel, and one failing early must not become an
  // unhandled rejection while another is still being awaited.
  const settled = await Promise.allSettled(optional.map(([, promise]) => promise));
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') items.push(...r.value);
    else errors.push(`${optional[i][0]}: ${r.reason?.message || r.reason}`);
  });
  const problem = await markRegionLocked(items);
  if (problem) errors.push(`region check skipped: ${problem}`);
  return { items, errors };
}
