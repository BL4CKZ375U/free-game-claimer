// Prototype, not wired into the extension: finds 100%-off games on STOVE (store.onstove.com).
// Facts and open questions: docs/research/stove.md. No dependencies.
//
// Try it live: node tools/prototypes/stove.mjs

export const STOVE_SEARCH = 'https://api.onstove.com/store/v2.0/products/search';

// The search refuses requests without both headers. X-Nation is the country the prices are
// for; a real version has to pick it honestly (see "Regions" in the research notes).
export const stoveHeaders = (nation = 'US') => ({ 'X-Lang': 'en', 'X-Nation': nation });

export function stoveSearchUrl({ currency = 'USD', size = 48, page = 1 } = {}) {
  const params = new URLSearchParams({
    currency_code: currency, page: String(page), size: String(size), direction: 'DISCOUNT',
    types: 'GAME', on_discount: 'true', 'price.min': '0', 'price.max': '0',
  });
  return `${STOVE_SEARCH}?${params}`;
}

// STOVE writes "free for good" as a discount that ends in 2099 or 2999.
const LIMITED_MAX_MS = 365 * 24 * 60 * 60 * 1000;

const httpsUrl = (v) => (typeof v === 'string' && v.startsWith('https://') ? v : '');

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
 * Reads a search answer. Pure: no network, no clock unless `now` is left out.
 * Throws if the answer isn't a product list, so an outage never looks like "no free games".
 * @param {any} json
 * @param {{ now?: number, includePermanent?: boolean }} [opts] includePermanent: also list paid
 *   games whose 100% discount has no real end date (they come back with endDate null).
 */
export function parseStove(json, { now = Date.now(), includePermanent = false } = {}) {
  const list = json?.value?.contents;
  if (json?.code !== 0 || !Array.isArray(list)) {
    throw new Error(`STOVE answered without a product list (code ${json?.code ?? 'none'})`);
  }
  const items = [];
  const seen = new Set();
  for (const p of list) {
    if (!isFreeNow(p, now) || seen.has(p.product_no)) continue;
    const { end } = p.amount.discount_period;
    const limited = end - now <= LIMITED_MAX_MS;
    if (!limited && !includePermanent) continue;
    seen.add(p.product_no);
    const id = String(p.product_no);
    items.push({
      key: `stove:${id}`,
      store: 'stove',
      id,
      productId: id,
      title: String(p.product_name).replace(/\s+/g, ' ').trim(),
      url: `https://store.onstove.com/en/games/${id}`,
      image: httpsUrl(p.title_image_rectangle) || httpsUrl(p.title_image_square),
      description: String(p.short_piece || '').replace(/\s+/g, ' ').trim(),
      endDate: limited ? new Date(end).toISOString() : null,
      status: 'available',
      note: limited ? '100% off sale' : '100% off, no end date',
    });
  }
  return items;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/tools/prototypes/stove.mjs')) {
  const res = await fetch(stoveSearchUrl(), { headers: stoveHeaders(), signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`api.onstove.com answered HTTP ${res.status}`);
  for (const i of parseStove(await res.json())) console.log(`${i.endDate}  ${i.title}  ${i.url}`);
}
