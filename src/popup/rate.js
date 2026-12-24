// When the popup may show its "Rate Free Game Claimer?" card. A pure function, so the
// limits can be tested exactly.
import { RATE_MIN_CLAIMS, RATE_AFTER_MS } from '../shared/constants.js';

/**
 * @param {object} o
 * @param {string} o.url This browser's review page ('' while there is none: never ask).
 * @param {Record<string, any>} o.claimed The claim history.
 * @param {{ asked?: number, snoozedUntil?: number, never?: boolean }} o.ask Earlier answers.
 * @param {boolean} o.clear Nothing else is showing, nothing is wrong and no check is running.
 * @param {number} o.now
 */
export function rateCardDue({ url, claimed, ask, clear, now }) {
  if (!url || !clear || ask.never || now < (ask.snoozedUntil || 0)) return false;
  // Games that were already in the library don't count: the extension didn't claim those.
  const times = Object.values(claimed).filter((c) => c.how === 'claimed').map((c) => c.at);
  return times.length >= RATE_MIN_CLAIMS && now - Math.min(...times) >= RATE_AFTER_MS;
}
