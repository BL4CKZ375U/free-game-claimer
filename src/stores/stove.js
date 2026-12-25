// STOVE (store.onstove.com): paid games that cost 0 for a while. Claimed on the game's own
// page (src/content/stove.js). See docs/research/stove.md
import { fetchJson } from './http.js';
import { safeImage } from '../shared/constants.js';

const STOVE_SEARCH = 'https://api.onstove.com/store/v2.0/products/search';

// The search refuses requests without both headers. X-Nation is the country the prices are for:
// always US, whoever asks, so it says nothing about the user.
const HEADERS = { 'X-Lang': 'en', 'X-Nation': 'US' };

export function stoveSearchUrl({ currency = 'USD', size = 48, page = 1 } = {}) {
  const params = new URLSearchParams({
    currency_code: currency, page: String(page), size: String(size), direction: 'DISCOUNT',
    types: 'GAME', on_discount: 'true', 'price.min': '0', 'price.max': '0',
  });
  return `${STOVE_SEARCH}?${params}`;
}

// STOVE writes "free for good" as a discount that ends in 2099 or 2999.
const LIMITED_MAX_MS = 365 * 24 * 60 * 60 * 1000;

/** Is this a paid base game that costs 0 right now? */
function isFreeNow(p, now) {
  const a = p?.amount;
  const start = a?.discount_period?.start;
  const end = a?.discount_period?.end;
  return (
    Number.isInteger(p?.product_no) &&
    !!p.product_name &&
    p.product_type === 'GAME' &&
    p.product_detail_type === 'BASIC' && // not a DLC
    p.demo === false &&
    p.paid === true && // always-free games are paid: false
    p.release_status === 'RELEASE' &&
    p.sale_status === 'START' &&
    p.restrict_status === 'NONE' &&
    p.disable_status?.status === 'NORMAL' &&
    typeof a?.original_price === 'number' && a.original_price > 0 &&
    a.sales_price === 0 && // strict: a missing price is never "free"
    a.discount_rate === 100 &&
    typeof start === 'number' && start <= now &&
    typeof end === 'number' && end > now
  );
}

/**
 * Reads a search answer. Throws if it isn't a product list (outages answer HTTP 200 too),
 * so a failure never looks like "no free games".
 * @param {any} json @param {{ now?: number, skipAdult?: boolean }} [opts]
 */
export function parseStove(json, { now = Date.now(), skipAdult = false } = {}) {
  const list = json?.value?.contents;
  if (json?.code !== 0 || !Array.isArray(list)) {
    throw new Error(`STOVE answered without a product list (code ${json?.code ?? 'none'})`);
  }
  const items = [];
  const seen = new Set();
  for (const p of list) {
    if (!isFreeNow(p, now) || seen.has(p.product_no)) continue;
    const { end } = p.amount.discount_period;
    if (end - now > LIMITED_MAX_MS) continue;
    // Korean age rating; games without one are listed.
    if (skipAdult && (p.ratings || []).some((r) => Number(r?.rating) >= 19)) continue;
    seen.add(p.product_no);
    const id = String(p.product_no);
    items.push({
      key: `stove:${id}`,
      store: 'stove',
      id,
      title: String(p.product_name).replace(/\s+/g, ' ').trim(),
      url: `https://store.onstove.com/en/games/${id}`,
      image: safeImage(p.title_image_rectangle) || safeImage(p.title_image_square),
      description: String(p.short_piece || '').replace(/\s+/g, ' ').trim(),
      endDate: new Date(end).toISOString(),
      status: 'available',
      note: '100% off sale',
      saleId: String(p.amount.discount_period.start), // a later sale of the same game is tried again
    });
  }
  return items;
}

export async function discoverStove(settings) {
  const opts = { skipAdult: settings.stoveSkipAdult !== false };
  return { items: parseStove(await fetchJson(stoveSearchUrl(), { headers: HEADERS }), opts) };
}
