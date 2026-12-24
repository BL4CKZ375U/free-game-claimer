# Humble Bundle: free games and giveaways

Checked 24 December 2026.

**Recommendation: skip.** Real giveaways look rare, and Humble's robots.txt forbids automated tools without written permission. If one appears, GamerPower is the better place to list it from.

Only `robots.txt` was requested from humblebundle.com. After reading it, no other Humble page was opened, so **nothing below about Humble's pages was seen first-hand**. No prototype was made for the same reason.

## Is there anything to claim?

Little sign of it now.

- The newest Humble Store giveaway found with a date was [Bomber Crew, January 2021](https://www.pcgamer.com/bomber-crew-is-free-until-saturday-in-the-humble-store-winter-sale/), for two days. Before that: Seven: Enhanced Edition (December 2020), F1 2018 (August 2020) and Aegis Defenders (May 2020), all on [PC Gamer's Humble Store page](https://www.pcgamer.com/tag/humble-store/).
- Later ones may exist. A search isn't proof that they stopped, and one [undated guide](https://trovegg.com/guides/game-giveaway-sites) still calls them occasional.
- [GamerPower's feed of free games](https://www.gamerpower.com/api/giveaways?type=game&sort-by=date) had 19 entries and none mentioned Humble.
- Headlines about "free Steam games" from Humble in 2026 are about **Humble Choice**, a paid subscription ([example](https://gamerant.com/steam-free-games-humble-choice-november-2026/)). Those aren't free.

## Where a list would come from

No giveaway page, feed or JSON was confirmed, so its fields (title, end date, normal price, region) are unknown. The `/api/` and `/search` paths are blocked in robots.txt.

## Claiming

All **reported** or **inferred**:

- [Kingdom: Classic, November 2020](https://www.gamingonlinux.com/2020/11/grab-a-free-copy-of-kingdom-classic-from-humble-store): you had to subscribe to the newsletter.
- Giveaways were usually Steam keys, sometimes limited in number ("while supplies last", [F1 2018](https://www.pcgamer.com/f1-2018-is-free-for-keeps-from-the-humble-store/)). So a claim has two parts: getting the key at Humble, then activating it on Steam.
- Our earlier notes ([RESEARCH.md](../RESEARCH.md)) say Humble usually needs a checkout with personal details.
- How the button, a price of 0, "already owned", "not logged in" and security checks look is **unknown**.

An extension shouldn't sign you up for a newsletter or fill in a checkout by itself, so even a working claim would stop and ask you.

## Checking the library

Inferred: the key would be on a signed-in page under `/home/`, which robots.txt blocks. It could only be read in a claim tab.

## Sites and permissions

Inferred: `https://www.humblebundle.com/*` as an optional site, plus Steam (already granted) for activating keys. No wildcard. The cost is one more site in the prompt, for something that may never be used.

## Rules

- [robots.txt](https://www.humblebundle.com/robots.txt) says any "robot, crawler, or other tool" that extracts content by automated means needs written permission from Ziff Davis, Humble's owner. It also blocks `/checkout`, `/order/`, `/home/`, `/user`, `/api/` and `/search`.
- The [terms of use](https://www.humblebundle.com/terms) weren't opened, so they still need to be read by a person.

## Open questions

- Has Humble given away a game to everyone since January 2021?
- Would Ziff Davis give permission?

**Effort if ever built:** L (newsletter, checkout and Steam keys, with few chances to test).

**Worth doing instead (S):** make sure a Humble giveaway in GamerPower's feed shows up under *Other stores*. That list is filtered by platform, and a Humble giveaway would probably be tagged Steam, which isn't one of the platforms asked for today.
