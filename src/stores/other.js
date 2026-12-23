// Other stores (via GamerPower): list-only giveaways the extension cannot claim by itself.
import { fetchJson, decode } from './http.js';
import { OTHER_PLATFORMS, safeLink, safeImage } from '../shared/constants.js';

// List-only: giveaways on stores this extension can't claim on by itself.

// IndieGala freebies show up on GamerPower too (as "<title> (IndieGala) Giveaway", tagged
// DRM-free); while the IndieGala store is on, they're listed there and not repeated here.
const coveredByOwnStore = (g, settings) => !!settings.stores?.indiegala && /\(indiegala\)/i.test(g.title || '');

export async function discoverOther(settings) {
  const platforms = Object.keys(OTHER_PLATFORMS).filter((p) => settings.otherPlatforms?.[p]);
  if (!platforms.length) return { items: [] };
  const list = await fetchJson(
    `https://www.gamerpower.com/api/filter?platform=${platforms.join('.')}&type=game&sort-by=date`
  );
  if (!Array.isArray(list)) return { items: [] };
  const items = list
    .filter((g) => g?.title && (!g.status || /active/i.test(g.status)))
    .filter((g) => !coveredByOwnStore(g, settings))
    .map((g) => {
      const end = g.end_date && g.end_date !== 'N/A' ? new Date(g.end_date.replace(' ', 'T') + 'Z') : null;
      const where = Object.entries(OTHER_PLATFORMS)
        .filter(([, label]) => new RegExp(label.replace('.', '\\.'), 'i').test(g.platforms || ''))
        .map(([, label]) => label);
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
