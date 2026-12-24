# Other lists of free games

Checked on 24 December 2026. **Result:** GamerPower, which the extension already reads, was the best source for more platforms, so *Other stores* now shows its VR, Humble Bundle, mobile and console giveaways (2.1.0). Nothing else was both useful and allowed.

| Source | Verdict | Why |
|---|---|---|
| [GamerPower](https://www.gamerpower.com/api-read) | **Used**, list-only | No key. Free to use with a link back. Had one VR giveaway and one mobile one on the day; no console or Humble ones |
| [LootScraper](https://github.com/eikowagenknecht/lootscraper) feeds | Ask the author first | Atom, no key (from its README; the feed wasn't opened). Has Humble Bundle and mobile games, but gets Humble's by scraping a site that forbids it |
| [CheapShark](https://apidocs.cheapshark.com/) | Skip | No key, but no end dates, and links must go through its own site. All 6 free items were Epic's. Its Humble store is switched off |
| [IsThereAnyDeal](https://github.com/IsThereAnyDeal/API) | Look again in 2027 | Best data on paper. Needs a key; new registrations are paused; no apps that compete with it |
| VRDB.app | Skip | Best Quest data, but every request needs a key, and a key in an extension is public |
| [FreeStuff](https://freestuffbot.xyz/api-policy) | Skip | Needs a key for each user |
| Reddit | Skip | robots.txt refuses every automated reader |
| [SteamDB](https://steamdb.info/faq/), [Unity Asset Store](https://unity.com/legal/as-terms), [Legacy Games](https://legacygames.com/terms-of-service/), [Game Jolt](https://gamejolt.com/terms), [PlayStation](https://www.playstation.com/en-us/legal/website-terms-of-use/) | Skip | Their terms forbid automated reading |
| queststoredb.com, GG.deals | Not assessed | They refuse the tool used for this research; a person could look |

## About GamerPower
- Its robots.txt closes `/api/` to crawlers, while its API page invites apps to use it. We follow the API page. Asking them would settle it.
- Half of its entries have no end date, and some are years old. They're listed without one.
- "Key giveaways" (a limited number of keys, usually for tasks) aren't listed.
- `VR` isn't in its documented filter, so the extension asks for everything once and filters the answer itself.
