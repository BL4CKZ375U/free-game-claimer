// Texts in the browser's language, from src/_locales/<lang>/messages.json (English when a
// language is missing). The activity log, the diagnostics and the CSV export stay in English,
// so that problem reports can be read. Tested by tests/locales.cjs.
import { STORES } from './constants.js';

const api = globalThis.browser ?? globalThis.chrome;

/** The language of the messages in use. Not always the browser's own: we may not have that one. */
export const LANG = api.i18n.getMessage('langTag') || 'en';
const plurals = new Intl.PluralRules(LANG);

/** The message `key`, with $1, $2… filled in. */
export const t = (key, ...values) => api.i18n.getMessage(key, values.map(String)) || key;

/** Like t(), in the right form for the number `n` (which is $1): key_one, key_few, key_other… */
export function tn(key, n, ...values) {
  const all = [n, ...values].map(String);
  return api.i18n.getMessage(`${key}_${plurals.select(n)}`, all) || api.i18n.getMessage(`${key}_other`, all) || key;
}

/** "GOG, IndieGala and Fab" (British English has no comma before "and"). */
export const joinNames = (names) => new Intl.ListFormat(LANG === 'en' ? 'en-GB' : LANG, { type: 'conjunction' }).format(names);

/** "5 min. ago", "in 20 min." */
export const relative = (n, unit) => new Intl.RelativeTimeFormat(LANG, { style: 'short' }).format(n, unit);

// Store names are names; only these two hold words.
export const storeName = (s) => (s === 'other' ? t('storeOther') : s === 'fab' ? t('storeFab') : STORES[s]?.name || s);
export const storeShort = (s) => (s === 'other' ? t('storeOtherShort') : STORES[s]?.short || s);

/**
 * Messages that page scripts and store modules save with a game, in English, and what to show
 * instead. Anything not listed (such as a store's own error text) is shown as it is.
 * @type {[string | RegExp, string][]}
 */
export const STORED_TEXTS = [
  ['100% off sale', 'noteSale'],
  ['Limited-time free asset', 'noteAsset'],
  [/^Mobile game · (.+)$/, 'noteMobile'],
  ['Epic needs the base game first (this is an add-on)', 'noteNeedsBase'],
  [/^Not free for you \(total (.+)\)$/, 'noteNotFreeTotal'],
  ['The checkout asks for payment', 'noteAsksPayment'],
  ['The Fab checkout shows a price', 'noteAsksPayment'],
  ['No longer free (the store shows "Buy Now")', 'noteNoLongerFree'],
  ['No longer free (itch.io shows a price)', 'noteNoLongerFree'],
  ['No free offer on the game page (it may have ended)', 'noteEnded'],
  ['This sale is download only: it cannot be added to a library', 'noteDownloadOnly'],
  ['itch.io did not confirm the claim', 'noteNotConfirmed'],
  ['No longer free (STOVE shows a price)', 'noteNoLongerFree'],
  ['STOVE did not confirm the claim', 'noteNotConfirmed'],
  ["STOVE's order was not confirmed", 'noteCheckoutUnfinished'],
  ['STOVE asks for an identity or age check', 'noteAgeCheck'],
  ["Epic isn't giving this account more free games for now. Trying again tomorrow", 'noteEpicLimit'],
  ['Not available in your region', 'noteRegion'],
  ['The checkout did not finish', 'noteCheckoutUnfinished'],
  ['Epic gate not passed', 'noteAgeCheck'],
  ['Steam age check could not be answered', 'noteAgeCheck'],
  ['The security check was not completed in time', 'noteCheckNotDone'],
  ['The security check keeps coming back', 'noteCheckNotDone'],
  ['Timed out', 'noteTimedOut'],
  ["The store reported success, but the game isn't in your library. It will be tried again.", 'noteNotInLibrary'],
  ['The giveaway has ended', 'noteEnded'],
  ['The listing page is gone', 'noteEnded'],
  ['Offer not listed any more', 'noteEnded'],
  ['No free claim button on the product page', 'noteEnded'],
  ['No claim button (the freebie may have ended)', 'noteEnded'],
  ['No free-to-keep offer on the page (it may have ended)', 'noteEnded'],
  ['Amazon asks you to link your store account. Finish it in the opened tab.', 'noteLinkAccount'],
  ["Fab's licence agreement was not accepted", 'noteEulaNotAccepted'],
  ['GOG did not confirm the claim', 'noteNotConfirmed'],
  ['IndieGala did not confirm the claim', 'noteNotConfirmed'],
  ['Luna did not mark the offer as collected', 'noteNotConfirmed'],
  ['Steam did not add the game to your library', 'noteNotConfirmed'],
  [/^Fab did not confirm the claim/, 'noteNotConfirmed'],
  [/^Steam is limiting requests/, 'noteStoreBusy'],
  ['Code saved', 'noteCodeSaved'],
  ['Claimed; open the offer page to see the code', 'noteCodeOnPage'],
];

/** A saved English message in the browser's language, where we have one. */
export function storedText(message) {
  if (LANG === 'en' || !message) return message || '';
  for (const [source, key] of STORED_TEXTS) {
    if (source === message) return t(key);
    const m = source instanceof RegExp && message.match(source);
    if (m) return t(key, ...m.slice(1));
  }
  return message;
}

/**
 * Fills in the fixed texts of a page: data-i18n (the text), and data-i18n-title,
 * data-i18n-placeholder and data-i18n-label (attributes).
 */
export function translatePage(doc) {
  doc.documentElement.lang = LANG;
  doc.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';
  for (const node of doc.querySelectorAll('[data-i18n]')) node.textContent = t(node.getAttribute('data-i18n'));
  for (const [name, attribute] of [['title', 'title'], ['placeholder', 'placeholder'], ['label', 'aria-label']]) {
    for (const node of doc.querySelectorAll(`[data-i18n-${name}]`)) node.setAttribute(attribute, t(node.getAttribute(`data-i18n-${name}`)));
  }
}
