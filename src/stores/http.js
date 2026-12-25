// Requests from the background to the store sites, and small parsing helpers.
import { isStoreUrl } from '../shared/constants.js';

const TIMEOUT_MS = 30_000;

export const decode = (s = '') =>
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
/** @param {string} url @param {RequestInit & { withCookies?: boolean }} [opts] */
export async function request(url, { withCookies = false, ...init } = {}) {
  if (!isStoreUrl(url)) throw new Error(`Blocked a request outside the store sites: ${String(url).slice(0, 80)}`);
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    referrerPolicy: 'no-referrer',
    ...init,
    credentials: withCookies ? 'include' : 'omit',
  });
  // A redirect off the store sites is refused too (the extension's CSP also blocks it).
  if (res.redirected && !isStoreUrl(res.url)) throw new Error(`${new URL(url).host} redirected outside the store sites`);
  if (!res.ok) {
    const host = new URL(url).host;
    // Cloudflare's bot check: only a real page in a tab can pass it, so this lookup is skipped.
    const challenged = res.status === 403 && res.headers.get('cf-mitigated') === 'challenge';
    const err = /** @type {FgcRequestError} */ (new Error(
      challenged ? `${host} asked for a browser security check (Cloudflare); skipped this time` : `${host} answered HTTP ${res.status}`
    ));
    err.status = res.status;
    err.challenged = challenged;
    throw err;
  }
  return res;
}
/** @param {string} url @param {RequestInit & { withCookies?: boolean }} [init] */
export async function fetchJson(url, init) {
  const body = await (await request(url, init)).text();
  // Some bot checks answer "200 OK" with a web page.
  if (/^\s*</.test(body)) throw new Error(`${new URL(url).host} answered with a web page instead of its list (maybe a security check); skipped this time`);
  return JSON.parse(body);
}
export const fetchText = async (url, init) => (await request(url, init)).text();

export const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1] ?? null;
