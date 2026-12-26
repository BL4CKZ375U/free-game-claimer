// Made-up games with generated cover art, for the store pictures, the website and the videos.
const DAY = 86_400_000;
const now = Date.now();

// Simple generated cover art: sky, sun, two hills. The popup shows https images from the
// stores' image hosts only, so the art is served from a mocked one (nothing is fetched).
const ART = new Map();
const art = (sky1, sky2, sun) => {
  const url = `https://cdn1.epicgames.com/fgc-store-assets/${ART.size}.svg`;
  ART.set(url, `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="215" viewBox="0 0 460 215">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient></defs>
  <rect width="460" height="215" fill="url(#g)"/><circle cx="330" cy="80" r="36" fill="${sun}"/>
  <path d="M0 215 L120 110 L210 180 L300 120 L460 215 Z" fill="#0d1117" opacity=".55"/>
  <path d="M0 215 L80 160 L170 200 L260 150 L460 215 Z" fill="#0d1117" opacity=".8"/></svg>`);
  return url;
};

const g = (store, id, title, extra) => ({
  key: `${store}:${id}`, store, id, title, url: `https://example.invalid/${id}`, status: 'available', ...extra,
});
const BASE = {
  epic: [
    g('epic', 'hollow-lantern', 'Hollow Lantern', { image: art('#1d3557', '#457b9d', '#f4a261'), endDate: new Date(now + 6 * DAY).toISOString(), description: 'Explore a drowned city by lantern light.', firstSeen: now - 3600_000 }),
    g('epic', 'starfall-tactics', 'Starfall Tactics', { image: art('#2b2d42', '#8d99ae', '#edf2f4'), endDate: new Date(now + 6 * DAY).toISOString(), description: 'Turn-based skirmishes across a shattered moon.' }),
    g('epic', 'neon-drift', 'Neon Drift', { image: art('#3c1642', '#086375', '#1dd3b0'), status: 'upcoming', startDate: new Date(now + 6 * DAY).toISOString(), endDate: new Date(now + 13 * DAY).toISOString(), description: 'Arcade racing through a city that never sleeps.' }),
  ],
  steam: [g('steam', '1234', 'Pixel Orchard', { image: art('#5f0f40', '#9a031e', '#fcd581'), description: 'Cozy farming and puzzles.', reviews: { total: 812, positive: 91 } })],
  gog: [g('gog', 'giveaway:quiet_harbor', 'Quiet Harbor', { image: art('#0b3d2e', '#2d6a4f', '#d8f3dc'), endDate: new Date(now + 2 * DAY).toISOString(), description: 'A fishing village mystery told over seven tides.' })],
  indiegala: [g('indiegala', 'lantern-keeper', 'Lantern Keeper', { image: art('#3d2c8d', '#916bbf', '#ffd6a5'), description: 'A small puzzle game about keeping the lights on.' })],
  fab: [g('fab', 'stylized-forest-kit', 'Stylized Forest Kit', { image: art('#1b4332', '#52b788', '#fefae0'), endDate: new Date(now + 9 * DAY).toISOString(), description: 'Trees, rocks and foliage for Unreal Engine.' })],
};
// The newest stores: on the website and in the videos, not in the store pictures.
const NEWEST = {
  itch: [g('itch', 'moss-and-machines', 'Moss & Machines', { image: art('#283618', '#606c38', '#fefae0'), endDate: new Date(now + 4 * DAY).toISOString(), description: 'Regrow a forest around a sleeping factory.' })],
  stove: [g('stove', 'paper-samurai', 'Paper Samurai', { image: art('#641220', '#e01e37', '#ffd6a5'), endDate: new Date(now + 5 * DAY).toISOString(), description: 'Fold, slash and unfold your way home.' })],
};

module.exports = { ART, BASE, NEWEST, art, g, now, DAY };
