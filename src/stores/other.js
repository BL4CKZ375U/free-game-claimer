// Other stores (via GamerPower): list-only giveaways the extension cannot claim by itself.
import { fetchJson, decode } from './http.js';
import { OTHER_PLATFORMS, safeLink, safeImage } from '../shared/constants.js';

// How GamerPower writes each platform (its "platforms" text). It has no Humble Bundle platform:
// those are recognised by name.
const PLATFORM = {
  ubisoft: /ubisoft|uplay/i,
  itchio: /itch\.?io/i,
  battlenet: /battle\.?net/i,
  origin: /\borigin\b|\bea\b/i,
  vr: /\bvr\b/i,
  'drm-free': /drm-free/i,
  android: /android/i,
  ios: /\bios\b/i,
  playstation: /playstation|\bps[45]\b/i,
  xbox: /xbox/i,
  switch: /switch/i,
};
const HUMBLE = /\(humble|humble (bundle|store|games)/i;

function platformsOf(g) {
  const found = Object.keys(PLATFORM).filter((p) => PLATFORM[p].test(g.platforms || ''));
  if (HUMBLE.test(`${g.title} ${g.description || ''} ${g.instructions || ''}`)) found.push('humble');
  return found;
}

// IndieGala freebies show up on GamerPower too (as "<title> (IndieGala) Giveaway", tagged
// DRM-free); while the IndieGala store is on, they're listed there and not repeated here.
// The same for Epic's weekly mobile games while they're switched on.
const coveredByOwnStore = (g, settings) =>
  (!!settings.stores?.indiegala && /\(indiegala\)/i.test(g.title || '')) ||
  (!!settings.stores?.epic && /epic games/i.test(g.platforms || '') &&
    ((settings.epicMobileAndroid && /android/i.test(g.platforms)) || (settings.epicMobileIos && /\bios\b/i.test(g.platforms))));
// Handed out until the keys run out, usually for tasks or a newsletter: not a free game in a store.
const isKeyDrop = (g) => /\bkeys? giveaway\b/i.test(g.title || '');

export async function discoverOther(settings) {
  const platforms = Object.keys(OTHER_PLATFORMS).filter((p) => settings.otherPlatforms?.[p]);
  if (!platforms.length) return { items: [] };
  // Everything in one request, filtered here: some platforms (VR) aren't in the documented filter.
  const list = await fetchJson('https://www.gamerpower.com/api/giveaways?type=game&sort-by=date');
  if (!Array.isArray(list)) return { items: [] };
  const items = list
    .filter((g) => g?.title && (!g.status || /active/i.test(g.status)))
    .filter((g) => !isKeyDrop(g) && !coveredByOwnStore(g, settings))
    .filter((g) => platformsOf(g).some((p) => platforms.includes(p)))
    .map((g) => {
      const end = g.end_date && g.end_date !== 'N/A' ? new Date(g.end_date.replace(' ', 'T') + 'Z') : null;
      const where = platformsOf(g).map((p) => OTHER_PLATFORMS[p]);
      return {
        key: `other:${g.id}`,
        store: 'other',
        id: String(g.id),
        title: decode(g.title).replace(/\s*\([^)]*\)\s*giveaway$/i, '').replace(/\s*giveaway$/i, ''),
        // A third-party link: only ever opened by your click, never scripted.
        url: safeLink(g.open_giveaway_url) || safeLink(g.gamerpower_url) || 'https://www.gamerpower.com/giveaways',
        image: safeImage(g.image || g.thumbnail),
        description: decode(g.description || '').slice(0, 220),
        endDate: end && !Number.isNaN(end.getTime()) ? end.toISOString() : null,
        status: 'manual',
        note: where.join(', ') || g.platforms || '',
      };
    });
  return { items };
}
