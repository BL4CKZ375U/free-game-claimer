// Finds free games for each store. Runs in the background script.
// Wherever a store has a public endpoint (or embeds its data in a page), it's read
// directly so no tab has to open. Stores that render offers only client-side are
// scanned in a claim tab instead (returned as `scan`).
import { discoverEpic } from './stores/epic.js';
import { discoverSteam } from './stores/steam.js';
import { discoverGog } from './stores/gog.js';
import { discoverIndieGala } from './stores/indiegala.js';
import { discoverItch } from './stores/itch.js';
import { discoverStove } from './stores/stove.js';
import { discoverPrime, discoverFab } from './stores/prime-fab.js';
import { discoverOther } from './stores/other.js';

export { parseGogGiveaway } from './stores/gog.js';
export { parseIndieGalaFreebies } from './stores/indiegala.js';

export const discover = {
  epic: discoverEpic,
  steam: discoverSteam,
  gog: discoverGog,
  indiegala: discoverIndieGala,
  itch: discoverItch,
  stove: discoverStove,
  prime: discoverPrime,
  fab: discoverFab,
  other: discoverOther,
};
