# Research notes (December 2026)

Before the 2.0 release we looked at similar projects, their issue trackers and press coverage. We wanted to know which features people use, what breaks most often, and what users ask for. This file records the findings and what was adopted.

All code in this repository was written independently. The projects below are GPL-3.0 / AGPL-3.0 licensed. Only facts were taken from them: store endpoints, page selectors, store behaviour, and user requests. No code was taken.

## Sources

| Source | What it is |
|---|---|
| [spin311/epic-free-games-claim](https://github.com/spin311/epic-free-games-claim) (GPL-3.0) | The "Free Game Claimer" browser extension (Chrome, Firefox, Firefox Android) that inspired this project. We read its releases and open and closed issues |
| [vogler/free-games-claimer](https://github.com/vogler/free-games-claimer) (AGPL-3.0) | Playwright/Docker script for Epic, Prime Gaming, GOG, Steam and others. It has the largest issue tracker on the topic |
| [RinaldySs/free-game-claimer](https://github.com/RinaldySs/free-game-claimer) | A recent browser extension with a GamerPower fallback, short intervals, and notify-only / manual modes |
| [TechSpot article](https://www.techspot.com/news/114949-browser-extension-automatically-claims-free-games-steam-epic.html), [TweakTown article](https://www.tweaktown.com/news/115281/this-free-browser-extension-automatically-claims-free-games-from-epic-steam-gog-and-prime-gaming/index.html) | Press coverage of the original extension and its feature set |
| Reddit, AMO reviews | AMO reviews, the Fab docs and the Unreal forums are covered in [RESEARCH-2.md](RESEARCH-2.md). Reddit refuses requests from the research server, so it is still not covered. |

## Problems users hit most, and how 2.0 handles them

| Problem (where reported) | What 2.0 does |
|---|---|
| Epic: "claim unfinished" / "store changed" after Epic redesigned checkout (most common spin311 issue) | The checkout accepts the current **Add to Library** button and still handles the older **Place Order**. It detects success through several signals: the confirmation text, the launcher prompt, or the "In Library" state. It also checks the checkout inside Epic's iframe |
| Epic: a paid order gets placed when a game isn't actually free in your region | The checkout reads the order total. If it isn't free, it **refuses** and marks the game *Not free for you* instead of retrying |
| Epic: captcha / Cloudflare "Just a moment" (vogler #183, #556, #573) | Visible captcha detection (it ignores Epic's hidden 0×0 hCaptcha frame), tab focus, ⚠ tab title, a notification, and 10 minutes to solve it. Epic claims are paced 30–90 s apart |
| Epic: region-locked or age/PIN-gated games loop forever | The content gate is recognised. Region locks become *Not available* and aren't retried; age and PIN gates ask you |
| Epic: redirects to `/site/` pages break the flow | Recognised and reported as an error instead of hanging |
| Steam: a free *package* that contains a paid game gets "claimed" (spin311 #377) | Only search rows whose final price is 0 are used, and the claim uses the page's free-license form |
| Steam: "can't reach store" / age gates | Age check handled (cookies, then the form). A login check runs before claiming |
| Prime: Amazon moved Prime Gaming to **Luna**, so old URLs 404 (vogler #557) and the login selector broke (vogler #569) | Uses luna.amazon.com/claims plus regional Luna sites, with current selectors for login and "no Prime" detection |
| Prime: games for other stores need account linking or give codes (vogler #315) | Chooses destinations. Linking leaves the tab open for you. Codes are saved and copyable, and GOG codes are redeemed automatically |
| GOG: claiming a giveaway subscribes you to newsletters | Optional automatic unsubscribe from marketing emails |
| GOG: one-time-password / sign-in prompts (vogler #473) | Detected as "not logged in" with a notification and a 12-hour pause |
| Content scripts running on normal store browsing (privacy concern) | No static content scripts. Store scripts are injected only into tabs the extension opens |
| Hard to report problems | **Copy diagnostics** (version, browser, settings, store status, recent log; no cookies or codes) |

## Features adopted

From spin311's release notes and feature requests:
* list-only mode
* claimed tab with search and CSV export
* skip rules: adult content, AI disclosure, review score and count
* daily check at a chosen hour
* new-game notifications
* toolbar badge
* sign-in notice
* captcha tab title
* first check delayed after install
* pending-codes list
* diagnostics for problem reports
* Firefox for Android support
* an **Ignore list** (spin311 #385)

From vogler's feature requests:
* Unreal/Fab assets (#44)
* Ubisoft and other launchers as list-only (#61)
* IndieGala (#80)
* Epic mobile games (#474)
* Prime → Microsoft/GOG codes (#315)
* Epic free games outside the weekly giveaway, i.e. 100%-off sales (#171)

From RinaldySs:
* a GamerPower feed for stores without automation ("Other stores")
* shorter intervals
* manual-only mode
* a one-click claim per game

## Not adopted (yet)

* **Fanatical / Humble freebies** (vogler #238): these usually need a checkout with personal details. That's too fragile to automate safely.
* **Ubisoft Connect, EA app, Battle.net claiming**: these need their own launchers or captcha-protected flows. They're listed (with links) instead.
* **Headless/Docker running**: out of scope for a browser extension. It runs in your normal browser session, which is also why it rarely sees the captchas headless tools get.
