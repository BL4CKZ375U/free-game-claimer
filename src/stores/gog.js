// GOG: the homepage giveaway and 100%-off games.
import { request, fetchJson, fetchText } from './http.js';
import { isStoreUrl } from '../shared/constants.js';

// The homepage embeds its sections as JSON; the giveaway section names the product.
export function parseGogGiveaway(html) {
  const raw = html.match(/<script id="gogcom-store-state" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  if (!raw) return { found: false };
  let state;
  try {
    state = JSON.parse(raw);
  } catch {
    return { found: false };
  }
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
  // Listed but not preloaded into the page: only the rendered page can tell.
  if (!key) return { found: false };
  const props = state[key]?.body?.properties;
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

export async function discoverGog() {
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
