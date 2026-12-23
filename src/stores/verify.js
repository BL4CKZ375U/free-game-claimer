// After a claim: is the game really in the library? Uses only the library checks the
// extension already makes (Steam's userdata, GOG's giveaway status), with the same cookie
// rules. Answers 'owned', 'notOwned' or 'unknown'; only a clear 'notOwned' counts against
// a claim, so a failed or empty answer (signed out, store down) never undoes one.
import { request } from './http.js';
import { steamOwnedApps } from './steam.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Steam updates the library list a few seconds after a claim: ask up to 3 times. */
export async function verifySteam(item, { tries = 3, gap = 4000 } = {}) {
  const appid = Number(String(item.key).split(':')[1]);
  if (!appid) return 'unknown';
  let answered = false;
  for (let i = 0; i < tries; i++) {
    if (i) await wait(gap);
    const owned = await steamOwnedApps(); // null when signed out or unreadable
    if (owned?.has(appid)) return 'owned';
    if (owned) answered = true;
  }
  return answered ? 'notOwned' : 'unknown';
}

/** GOG's giveaway status: 200 {isClaimed}; 401 signed out; 404 no giveaway running. */
export async function verifyGogGiveaway({ tries = 2, gap = 4000 } = {}) {
  let answer = 'unknown';
  for (let i = 0; i < tries; i++) {
    if (i) await wait(gap);
    try {
      const res = await request('https://www.gog.com/giveaway/status', { withCookies: true, headers: { Accept: 'application/json' } });
      const json = await res.json().catch(() => null);
      if (json?.isClaimed === true) return 'owned';
      if (json?.isClaimed === false) answer = 'notOwned';
    } catch {}
  }
  return answer;
}
