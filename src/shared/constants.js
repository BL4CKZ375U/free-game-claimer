// Shared between the background script and the popup.

export const STORES = {
  epic: {
    name: 'Epic Games',
    short: 'Epic',
    loginUrl: 'https://store.epicgames.com/login',
    homeUrl: 'https://store.epicgames.com/en-US/free-games',
  },
  prime: {
    name: 'Prime Gaming',
    short: 'Prime',
    loginUrl: 'https://gaming.amazon.com/home',
    homeUrl: 'https://gaming.amazon.com/home',
  },
  steam: {
    name: 'Steam',
    short: 'Steam',
    loginUrl: 'https://store.steampowered.com/login/',
    homeUrl: 'https://store.steampowered.com/search/?maxprice=free&specials=1',
  },
  gog: {
    name: 'GOG',
    short: 'GOG',
    loginUrl: 'https://www.gog.com/en/',
    homeUrl: 'https://www.gog.com/en/',
  },
  indiegala: {
    name: 'IndieGala',
    short: 'IndieGala',
    loginUrl: 'https://www.indiegala.com/login',
    homeUrl: 'https://freebies.indiegala.com/',
  },
};

export const STORE_ORDER = ['epic', 'prime', 'steam', 'gog', 'indiegala'];

export const INTERVALS = {
  '1h': { label: 'Every hour', minutes: 60 },
  '6h': { label: 'Every 6 hours', minutes: 360 },
  '12h': { label: 'Every 12 hours', minutes: 720 },
  '24h': { label: 'Once a day', minutes: 1440 },
  startup: { label: 'Only when the browser starts', minutes: 0 },
};

export const DEFAULT_SETTINGS = {
  stores: { epic: true, prime: false, steam: true, gog: true, indiegala: true },
  interval: '6h',
  runOnStartup: true,
  autoClaim: true,
  notifications: true,
  // 'tab' = inactive tab in the current window, 'window' = separate minimized window
  tabMode: 'tab',
  steamMinPositive: 0, // % positive reviews required (0 = off)
  steamMinReviews: 0, // minimum number of reviews (0 = off)
  steamIncludeDlc: false,
};

// How many times an item is retried before it is marked as failed.
export const MAX_ATTEMPTS = 3;
// After a "not logged in" result, wait this long before trying that store again automatically.
export const LOGIN_BACKOFF_MS = 12 * 60 * 60 * 1000;
