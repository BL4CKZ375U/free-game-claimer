// IndieGala freebies.
import { fetchText, decode, attr } from './http.js';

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

export async function discoverIndieGala() {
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
