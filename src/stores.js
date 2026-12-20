// Discovery of free games for each store. Runs in the background script.
// Stores with public JSON endpoints are queried directly; stores that only
// expose giveaways in their web pages are scanned in a claim tab (see runTask).

const decode = (s = '') =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();

async function fetchJson(url, init) {
  const res = await fetch(url, { credentials: 'include', ...init });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
  return res.json();
}

async function fetchText(url, init) {
  const res = await fetch(url, { credentials: 'include', ...init });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
  return res.text();
}

/* ------------------------------------------------------------------ Epic */

async function discoverEpic() {
  const lang = 'en-US';
  const country = (globalThis.navigator?.language?.split('-')[1] || 'US').toUpperCase();
  const url =
    'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions' +
    `?locale=${lang}&country=${country}&allowCountries=${country}`;
  const json = await fetchJson(url, { credentials: 'omit' });
  const elements = json?.data?.Catalog?.searchStore?.elements || [];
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

    const isFreeNow =
      !!current &&
      el.price?.totalPrice?.discountPrice === 0 &&
      new Date(current.startDate) <= new Date() &&
      new Date(current.endDate) > new Date();
    if (current && !isFreeNow && !upcoming) continue;

    const slug =
      el.catalogNs?.mappings?.find((m) => m.pageType === 'productHome')?.pageSlug ||
      el.offerMappings?.find((m) => m.pageType === 'productHome')?.pageSlug ||
      (el.productSlug && el.productSlug !== '[]' ? el.productSlug.replace(/\/home$/, '') : '') ||
      (el.urlSlug && !/^[0-9a-f]{32}$/.test(el.urlSlug) ? el.urlSlug : '');
    if (!slug) continue;

    const isBundle =
      el.offerType === 'BUNDLE' || (el.categories || []).some((c) => c.path === 'bundles');
    const img =
      ['OfferImageWide', 'DieselStoreFrontWide', 'Thumbnail', 'OfferImageTall']
        .map((t) => el.keyImages?.find((k) => k.type === t)?.url)
        .find(Boolean) || '';

    const offer = isFreeNow ? current : upcoming;
    items.push({
      key: `epic:${slug}`,
      store: 'epic',
      id: slug,
      title: el.title,
      url: `https://store.epicgames.com/${lang}/${isBundle ? 'bundles' : 'p'}/${slug}`,
      purchaseUrl: `https://store.epicgames.com/purchase?offers=1-${el.namespace}-${el.id}`,
      image: img,
      description: el.description || '',
      startDate: offer.startDate,
      endDate: offer.endDate,
      status: isFreeNow ? 'available' : 'upcoming',
    });
  }
  return { items };
}

/* ----------------------------------------------------------------- Steam */

async function steamReviews(appid) {
  try {
    const json = await fetchJson(
      `https://store.steampowered.com/appreviews/${appid}?json=1&language=all&purchase_type=all&num_per_page=0`,
      { credentials: 'omit' }
    );
    const s = json?.query_summary;
    if (!s) return null;
    const total = s.total_reviews || 0;
    return {
      total,
      positive: total ? Math.round((s.total_positive / total) * 100) : 0,
      desc: s.review_score_desc || '',
    };
  } catch {
    return null;
  }
}

async function steamDetails(appid) {
  try {
    const json = await fetchJson(
      `https://store.steampowered.com/api/appdetails?appids=${appid}&l=english`
    );
    return json?.[appid]?.success ? json[appid].data : null;
  } catch {
    return null;
  }
}

async function discoverSteam(settings) {
  const params = new URLSearchParams({
    query: '',
    start: '0',
    count: '50',
    maxprice: 'free',
    specials: '1',
    infinite: '1',
    l: 'english',
  });
  if (!settings.steamIncludeDlc) params.set('category1', '998'); // games only
  const json = await fetchJson(`https://store.steampowered.com/search/results/?${params}`);
  const html = json?.results_html || '';
  const rows = html.split(/<a\s/).slice(1);
  const items = [];

  for (const row of rows) {
    const appid = row.match(/data-ds-appid="(\d+)"/)?.[1];
    const href = row.match(/href="([^"]+)"/)?.[1] || '';
    if (!appid || !/\/app\//.test(href)) continue; // skip bundles / packages
    const title = decode(row.match(/<span class="title">([^<]*)<\/span>/)?.[1] || `App ${appid}`);
    const smallImg = row.match(/<img[^>]+src="([^"]+)"/)?.[1] || '';

    const [details, reviews] = await Promise.all([steamDetails(appid), steamReviews(appid)]);
    const item = {
      key: `steam:${appid}`,
      store: 'steam',
      id: appid,
      appid,
      title,
      url: `https://store.steampowered.com/app/${appid}/`,
      image: details?.header_image || smallImg,
      description: decode(details?.short_description || ''),
      endDate: null,
      status: 'available',
      reviews,
    };

    if (details?.type && details.type !== 'game' && !settings.steamIncludeDlc) continue;

    const minPos = Number(settings.steamMinPositive) || 0;
    const minCount = Number(settings.steamMinReviews) || 0;
    if (minPos || minCount) {
      if (!reviews) {
        item.status = 'filtered';
        item.note = 'Review score unavailable';
      } else if (reviews.total < minCount) {
        item.status = 'filtered';
        item.note = `Only ${reviews.total} reviews`;
      } else if (reviews.positive < minPos) {
        item.status = 'filtered';
        item.note = `${reviews.positive}% positive`;
      }
    }
    items.push(item);
  }
  return { items };
}

/* ------------------------------------------------------------------- GOG */

async function discoverGog() {
  const items = [];
  const errors = [];

  // 1) Paid games that are temporarily 100% off.
  try {
    const params = new URLSearchParams({
      limit: '48',
      order: 'desc:trending',
      discounted: 'eq:true',
      price: 'between:0,0',
      productType: 'in:game,pack',
      page: '1',
      countryCode: 'US',
      locale: 'en-US',
      currencyCode: 'USD',
    });
    const json = await fetchJson(`https://catalog.gog.com/v1/catalog?${params}`, {
      credentials: 'omit',
    });
    for (const p of json?.products || []) {
      const final = parseFloat(p.price?.finalMoney?.amount ?? p.price?.final?.replace(/[^\d.]/g, '') ?? 'NaN');
      const base = parseFloat(p.price?.baseMoney?.amount ?? p.price?.base?.replace(/[^\d.]/g, '') ?? '0');
      if (!(final === 0 && base > 0)) continue; // must be a real discount, not free-to-play
      items.push({
        key: `gog:${p.id}`,
        store: 'gog',
        id: String(p.id),
        productId: String(p.id),
        title: p.title,
        url: p.storeLink || `https://www.gog.com/en/game/${p.slug}`,
        image: p.coverHorizontal || p.coverVertical || '',
        description: (p.genres || []).map((g) => g.name).join(', '),
        endDate: null,
        status: 'available',
        mode: 'product',
      });
    }
  } catch (e) {
    errors.push(`catalog: ${e.message}`);
  }

  // 2) The homepage giveaway banner. Checked with a cheap HTML fetch first so a
  //    tab only opens when a giveaway is actually running.
  let needsScan = false;
  try {
    const html = await fetchText('https://www.gog.com/en/');
    needsScan = /id="giveaway"|class="[^"]*giveaway|<giveaway[\s>]|giveaway-banner|giveawayBanner/i.test(html);
  } catch (e) {
    needsScan = true; // couldn't tell: let the tab scan decide
    errors.push(`homepage: ${e.message}`);
  }

  return {
    items,
    scan: needsScan ? { url: 'https://www.gog.com/en/', mode: 'scan' } : null,
    errors,
  };
}

/* ------------------------------------------------- IndieGala & Prime */
// These sites render their giveaways client-side, so they're always scanned
// in a claim tab by the matching content script.

function discoverIndieGala() {
  return { items: [], scan: { url: 'https://freebies.indiegala.com/', mode: 'scan' } };
}

function discoverPrime() {
  return { items: [], scan: { url: 'https://gaming.amazon.com/home', mode: 'scan' } };
}

export const discover = {
  epic: discoverEpic,
  steam: discoverSteam,
  gog: discoverGog,
  indiegala: discoverIndieGala,
  prime: discoverPrime,
};
