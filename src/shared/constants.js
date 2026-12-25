// Shared between the background script and the popup.

export const LUNA_REGIONAL_HOSTS = [
  'luna.amazon.co.uk', 'luna.amazon.de', 'luna.amazon.fr', 'luna.amazon.it', 'luna.amazon.es',
  'luna.amazon.ca', 'luna.amazon.nl', 'luna.amazon.com.be', 'luna.amazon.pl', 'luna.amazon.se',
];

/**
 * origins: site access the store needs. Epic and Steam are granted at install;
 * the others are optional and requested when the store is switched on.
 * note: the message (src/_locales) shown with the store in Settings.
 * script: the page script injected into the extension's own claim tabs.
 */
export const STORES = {
  epic: {
    name: 'Epic Games',
    short: 'Epic',
    loginUrl: 'https://www.epicgames.com/id/login?redirectUrl=https%3A%2F%2Fstore.epicgames.com%2Fen-US%2F',
    homeUrl: 'https://store.epicgames.com/en-US/free-games',
    libraryUrl: 'https://store.epicgames.com/en-US/library',
    origins: [
      'https://store.epicgames.com/*',
      'https://www.epicgames.com/*',
      'https://store-site-backend-static-ipv4.ak.epicgames.com/*',
      'https://egs-platform-service.store.epicgames.com/*',
    ],
    required: true,
    script: 'epic',
  },
  steam: {
    name: 'Steam',
    short: 'Steam',
    loginUrl: 'https://store.steampowered.com/login/',
    homeUrl: 'https://store.steampowered.com/search/?maxprice=free&specials=1',
    libraryUrl: 'https://store.steampowered.com/account/licenses/',
    origins: ['https://store.steampowered.com/*', 'https://api.steampowered.com/*'],
    required: true,
    script: 'steam',
    note: 'noteSteam',
    risk: 'riskSteam', // shown in a dialog before the store can be switched on
  },
  gog: {
    name: 'GOG',
    short: 'GOG',
    loginUrl: 'https://www.gog.com/en/',
    homeUrl: 'https://www.gog.com/en/',
    libraryUrl: 'https://www.gog.com/en/account',
    origins: ['https://www.gog.com/*', 'https://catalog.gog.com/*', 'https://login.gog.com/*'],
    script: 'gog',
  },
  indiegala: {
    name: 'IndieGala',
    short: 'IndieGala',
    loginUrl: 'https://www.indiegala.com/login',
    homeUrl: 'https://freebies.indiegala.com/',
    libraryUrl: 'https://www.indiegala.com/library',
    origins: ['https://freebies.indiegala.com/*', 'https://www.indiegala.com/*'],
    script: 'indiegala',
  },
  prime: {
    name: 'Prime Gaming',
    short: 'Prime',
    loginUrl: 'https://luna.amazon.com/claims/home',
    homeUrl: 'https://luna.amazon.com/claims/home',
    libraryUrl: 'https://luna.amazon.com/claims/home',
    origins: [
      'https://gaming.amazon.com/*',
      'https://luna.amazon.com/*',
      ...LUNA_REGIONAL_HOSTS.map((h) => `https://${h}/*`),
      'https://www.amazon.com/ap/*',
    ],
    script: 'prime',
    note: 'noteNeedsPrime',
  },
  fab: {
    name: 'Fab (Unreal assets)',
    short: 'Fab',
    loginUrl: 'https://www.fab.com/',
    homeUrl: 'https://www.fab.com/limited-time-free',
    libraryUrl: 'https://www.fab.com/library',
    // www.epicgames.com: Fab's checkout is Epic's, shown in a frame from there.
    origins: ['https://www.fab.com/*', 'https://www.epicgames.com/*'],
    script: 'fab',
    note: 'noteFab',
  },
  itch: {
    name: 'itch.io',
    short: 'itch.io',
    loginUrl: 'https://itch.io/login',
    homeUrl: 'https://itch.io/games/on-sale',
    libraryUrl: 'https://itch.io/my-purchases',
    // Every creator has a site of their own, <creator>.itch.io, and claims happen there.
    origins: ['https://itch.io/*', 'https://*.itch.io/*'],
    script: 'itch',
    note: 'noteItch',
  },
  stove: {
    name: 'STOVE',
    short: 'STOVE',
    loginUrl: 'https://store.onstove.com/en',
    homeUrl: 'https://store.onstove.com/en',
    // The search (without cookies) and, for claims, the store's own pages.
    origins: ['https://api.onstove.com/*', 'https://store.onstove.com/*'],
    script: 'stove',
  },
  other: {
    name: 'Other stores',
    short: 'Other',
    loginUrl: 'https://www.gamerpower.com/giveaways',
    homeUrl: 'https://www.gamerpower.com/giveaways',
    origins: ['https://www.gamerpower.com/*'],
    note: 'noteOther',
    notifyOnly: true,
  },
};

export const STORE_ORDER = ['epic', 'prime', 'steam', 'gog', 'indiegala', 'itch', 'fab', 'stove', 'other'];

// Platforms listed by the "Other stores" source (GamerPower's platform ids).
// Names in the popup; how GamerPower names them is in src/stores/other.js.
export const OTHER_PLATFORMS = {
  ubisoft: 'Ubisoft',
  itchio: 'itch.io',
  battlenet: 'Battle.net',
  origin: 'EA app',
  humble: 'Humble Bundle',
  vr: 'Meta Quest & VR',
  'drm-free': 'DRM-free',
  android: 'Android',
  ios: 'iOS',
  playstation: 'PlayStation',
  xbox: 'Xbox',
  switch: 'Nintendo Switch',
};

// Where a Prime Gaming offer ends up, by the suffix of its claim page's slug.
export const PRIME_DESTINATIONS = {
  aga: 'Amazon Games app',
  epic: 'Epic Games Store',
  gog: 'GOG',
  microsoft: 'Microsoft Store',
  legacy: 'Legacy Games',
};

// Their names are the messages every_1h, every_3h…
export const INTERVALS = {
  '1h': { minutes: 60 },
  '3h': { minutes: 180 },
  '6h': { minutes: 360 },
  '12h': { minutes: 720 },
  daily: { minutes: 1440 },
  weekly: { minutes: 10080 },
  startup: { minutes: 0 },
  manual: { minutes: 0 },
};

export const DEFAULT_SETTINGS = {
  // Steam is off until the user has seen its warning. Saved settings keep their own choice.
  stores: { epic: true, steam: false, prime: false, gog: false, indiegala: false, itch: false, fab: false, stove: false, other: false },
  interval: '6h',
  dailyHour: 18, // also for the weekly check
  weeklyDay: 4, // 0 = Sunday; Thursday is when Epic changes its weekly games
  runOnStartup: true,
  autoClaim: false, // off = games are only listed; the popup offers to turn it on (see autoClaimAsk)
  notifyClaimed: true,
  notifyNew: false,
  // 'tab' = inactive tab in the current window, 'window' = separate minimized window
  tabMode: 'tab',
  // Epic
  epicSales: true, // paid games temporarily 100% off
  epicMobileAndroid: false,
  epicMobileIos: false,
  epicPace: true, // one Epic claim at a time with a 30–90 s pause (fewer captchas)
  // Steam
  steamMinPositive: 0,
  steamMinReviews: 0,
  steamIncludeDlc: true,
  steamSkipMature: true,
  steamSkipAi: true,
  // GOG
  gogUnsubscribe: true, // only acts when GOG is switched on
  // Fab: accept Fab's one-time End User License Agreement for the user (on by default; can be switched off)
  fabAcceptEula: true,
  // Prime Gaming: which destinations to claim codes / games for
  primeDestinations: { aga: true, epic: false, gog: false, microsoft: false, legacy: false },
  primeRedeemGog: false, // redeem GOG codes on gog.com automatically (needs GOG access); off = Redeem button
  // IndieGala: spin its free daily wheel. Never switched on by switching the store on.
  indiegalaWheel: false,
  // STOVE: games rated for adults only
  stoveSkipAdult: true,
  // STOVE: agree to its order notes for the user (on by default; can be switched off)
  stoveAcceptTerms: true,
  // Other stores
  otherPlatforms: { ubisoft: true, itchio: true, battlenet: true, origin: true, humble: true, vr: true, 'drm-free': false, android: false, ios: false, playstation: false, xbox: false, switch: false },
  welcomeDone: false,
};

export const MAX_ATTEMPTS = 3;
// Failed items get a fresh set of attempts after this long.
export const RETRY_AFTER_MS = 24 * 60 * 60 * 1000;
// After a "not logged in" result, automatic claims for that store pause this long.
export const LOGIN_BACKOFF_MS = 12 * 60 * 60 * 1000;
// Pause between Epic claims (random in this range) when epicPace is on.
export const EPIC_PAUSE_MS = [30_000, 90_000];
// Epic says this account can't take more free games for now: no automatic Epic claims this long.
export const EPIC_LIMIT_MS = 24 * 60 * 60 * 1000;
// Pause between Fab claims (random in this range), so a week with many free assets
// isn't bought in a quick burst.
export const FAB_PAUSE_MS = [10_000, 25_000];
// itch.io lists hundreds of free games in sale seasons: at most this many claim tabs per
// check, with a pause (random in this range) after each claim.
export const ITCH_MAX_PER_CHECK = 10;
export const ITCH_PAUSE_MS = [10_000, 25_000];
export const STOVE_PAUSE_MS = [10_000, 25_000];
// Items first seen within this window get a "New" tag.
export const NEW_TAG_MS = 24 * 60 * 60 * 1000;

// "Rate us" card in the popup: only after this many games claimed by the extension, and this
// long after the first of them. "Not now" waits, and it asks at most this many times.
export const RATE_MIN_CLAIMS = 5;
export const RATE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
export const RATE_SNOOZE_MS = 60 * 24 * 60 * 60 * 1000;
export const RATE_MAX_ASKS = 2;
// Each browser store's review page for this extension. Empty until the store has approved
// it: while a browser's link is empty, the card never shows there.
export const REVIEW_URLS = {
  chrome: 'https://chromewebstore.google.com/detail/free-game-claimer/njelcdflchkcmcnmfboanfplhhlklcik/reviews',
  edge: '', // https://microsoftedge.microsoft.com/addons/detail/<id>
  firefox: '', // https://addons.mozilla.org/firefox/addon/<slug>/reviews/
};

export const originsFor = (store) => STORES[store]?.origins || [];

/* ------------------------------------------------------------ URL safety */
// Every request the extension makes and every tab it scripts must stay on these
// hosts. Anything taken from a page or a feed is checked before it's used.

const hostOf = (origin) => origin.replace(/^https:\/\//, '').replace(/\/.*$/, '');
const isWildcard = (host) => host.startsWith('*.');
export const STORE_HOSTS = Object.fromEntries(
  Object.entries(STORES).map(([k, s]) => [k, new Set(s.origins.map(hostOf).filter((h) => !isWildcard(h)))])
);
// Stores whose claim tabs may also open a site one level below a host ("*.itch.io").
const CLAIM_SUBDOMAINS = Object.fromEntries(
  Object.entries(STORES).map(([k, s]) => [k, s.origins.map(hostOf).filter(isWildcard).map((h) => h.slice(1))])
);
const isClaimSubdomain = (host, store) =>
  (CLAIM_SUBDOMAINS[store] || []).some((end) => host.endsWith(end) && /^[a-z0-9_-]+$/.test(host.slice(0, -end.length)));
export const ALL_HOSTS = new Set(Object.values(STORE_HOSTS).flatMap((set) => [...set]));

function parseHttps(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

/**
 * True for an https URL on one of `store`'s hosts, or without `store` on any store's. Only
 * with `store` (links and claim tabs) do itch.io's creator sites count: the background's own
 * requests ask without it, so they never go there.
 */
export function isStoreUrl(url, store) {
  const u = parseHttps(url);
  if (!u) return false;
  return store ? !!STORE_HOSTS[store]?.has(u.hostname) || isClaimSubdomain(u.hostname, store) : ALL_HOSTS.has(u.hostname);
}

// Pages that redeem Prime Gaming codes, by destination.
export const REDEEM_URLS = {
  gog: 'https://www.gog.com/en/redeem',
  microsoft: 'https://account.microsoft.com/billing/redeem',
  legacy: 'https://www.legacygames.com/',
};
const REDEEM_HOSTS = new Set(['www.gog.com', 'account.microsoft.com', 'redeem.microsoft.com', 'promo.legacygames.com', 'www.legacygames.com']);

/** A safe redeem page for a code: the given URL only if it's on a known redeem host. */
export function safeRedeemUrl(url, destination) {
  const u = parseHttps(url);
  if (u && (REDEEM_HOSTS.has(u.hostname) || ALL_HOSTS.has(u.hostname))) return u.href;
  return REDEEM_URLS[destination] || STORES.prime.homeUrl;
}

/** An https link that is safe to open in a normal tab for the user (no javascript:, data:, file: …). */
/** The project's GitHub repo and website (opened only when the user clicks a link to them). */
export const REPO_URL = 'https://github.com/BL4CKZ375U/free-game-claimer';
export const SITE_URL = 'https://bl4ckz375u.github.io/free-game-claimer/';

export const safeLink = (url) => parseHttps(url)?.href || null;

/** Cover images are shown only from https URLs. */
export const safeImage = (url) => parseHttps(url)?.href || '';

/** Settings with only known keys and values of the right type; anything else falls back to the default. */
export function sanitizeSettings(saved) {
  const src = saved && typeof saved === 'object' ? saved : {};
  const out = {};
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    const v = src[key];
    if (def && typeof def === 'object') {
      out[key] = {};
      for (const [k, d] of Object.entries(def)) out[key][k] = typeof v?.[k] === 'boolean' ? v[k] : d;
    } else if (typeof def === 'boolean') {
      out[key] = typeof v === 'boolean' ? v : def;
    } else if (typeof def === 'number') {
      out[key] = Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : def;
    } else {
      out[key] = typeof v === 'string' ? v : def;
    }
  }
  if (!INTERVALS[out.interval]) out.interval = DEFAULT_SETTINGS.interval;
  if (!['tab', 'window'].includes(out.tabMode)) out.tabMode = DEFAULT_SETTINGS.tabMode;
  out.dailyHour = Math.min(23, Math.max(0, Math.trunc(out.dailyHour)));
  out.weeklyDay = Math.min(6, Math.max(0, Math.trunc(out.weeklyDay)));
  out.steamMinPositive = Math.min(100, Math.max(0, out.steamMinPositive));
  out.steamMinReviews = Math.max(0, Math.trunc(out.steamMinReviews));
  return out;
}
