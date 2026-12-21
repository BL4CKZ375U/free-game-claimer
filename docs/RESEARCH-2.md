# Research, part 2: Fab docs, Unreal forums and add-on store reviews (2026-12-21)

Follow-up to [RESEARCH.md](RESEARCH.md), covering the sources the first pass couldn't reach. Facts only; no code was taken from other projects.

## Reachability
Worked:
- AMO API v5: search and ratings endpoints, no problems.
- forums.unrealengine.com: `search.json` and `/t/<id>.json` both work.
- dev.epicgames.com docs (en-US): HTML fetched.
- chromewebstore.google.com: search page returned 200, and the HTML held the listing slugs. Reviews are JS-rendered, so I did not read them.
- WebSearch: used for everything below that cites a news or help page.

Did not work:
- Reddit: old.reddit.com returned 403 via curl. No Reddit data was read.
- epicgames.com/help: curl got a JS/cookie challenge ("Enable JavaScript and cookies"). I used WebSearch snippets only.
- Steam community forums, IndieGala and Fab live pages were not fetched. IndieGala CDN (www.indiegalacdn.com) was blocked by the proxy, which is not a concern for this research.
- The docs page has a `?lang=ar` variant; I did not check what other languages exist.

Everything under Q3–Q5 is from WebSearch snippets: lower confidence.

## Q1 Fab Limited-Time Free
- Docs (https://dev.epicgames.com/documentation/fab/purchasing-and-downloading-assets-in-fab?lang=en-US):
  - "For a free product, you can download or add the product directly to your library from the product listing when you accept the applicable EULA."
  - In the Wishlist cart flow, the license prompt offers "Add to Cart" for a priced licence or "Add to My Library" for a free licence.
  - Priced flow: "Buy now" or "Add to cart". The EULA prompt appears only if you have not accepted the latest version.
  - Currency follows the location set on the Epic account.
- The current Limited-Time Free flow uses Buy now or Add to cart on a discounted-to-0 listing, then checkout. Our log shows "Buy now (free checkout)" works for Frostscape and VLGS. Forum evidence below suggests the button label varies by listing state.
- Cadence (https://forums.unrealengine.com/t/2738884, accessed 2026-12): a new set every two weeks, switching around 10:00 ET (10:00 AM ET → 9:59 AM ET two weeks later). Later posts use UTC timestamps (e.g. 14:00Z → 13:59Z/15:00Z). The window is not always exactly 14 days (a window ending 15:00Z in Oct/Nov 2026 – DST).
- Personal vs Professional (https://forums.unrealengine.com/t/2305601, 2025-01-29):
  - Epic says both standard tiers have identical usage rights. The difference is the buyer's status (revenue over 100K USD) at purchase.
  - https://forums.unrealengine.com/t/2241049 (closed "working as intended", 2025-06-10): once one licence is claimed, the other shows "Download" instead of "Buy now". Claiming both is no longer possible. Expect the other tier to look "owned".
  - https://forums.unrealengine.com/t/2690632 (2026-01-08): the Professional tier snaps back to Personal on selection. Workarounds reported: the desktop Epic launcher's Fab tab. Treat Personal as the default and never require Professional.
  - https://forums.unrealengine.com/t/2241049 and 2214091 (2024-12): the licence dropdown "glitches" back to Personal after selection. Code must read the selected tier after choosing it.
  - https://forums.unrealengine.com/t/2650424 (2025-08): users selecting Professional by mistake despite earning under 100K. A claimer should prefer Personal.
- Errors:
  - "Oops, an error has occurred. Please try again" on Buy/Add to cart after the EULA (https://forums.unrealengine.com/t/2276953, 2025-01-14, fixed upstream).
  - "Wasn't able to add product to your cart!" / "Ooops an error occurred, please try again later!" (https://forums.unrealengine.com/t/2307499, 2025-01-28). Epic stated this was an EU-side error for the final hours before rotation. Note a poster's claim that time-limit expiry (all times ET) can make cart adds fail near rotation.
  - "Not Free" red bar on bundles (https://forums.unrealengine.com/t/2500773, 2025-05-10). Bundles in the free section may not be claimable.
  - Listings still showing full price right after the weekly swap (https://forums.unrealengine.com/t/2659219 and 2659229, 2025-09-23). Epic said there was a "short delay in the discount being applied". Do not claim in the first minutes after rotation.
  - I did not find "There was a problem processing your request" quoted in these threads. UNCERTAIN: exact wording on the live site.
- Rate limits: none documented. UNCERTAIN.
- Already-owned display: docs page does not state a label (the Fab window docs mention an "already in library" field without quoting it). Forums say the other-tier button reads "Download" rather than "Buy now". Our log's "No free claim button found (buttons: , , ,)" for "Inspection System Pro by Moonville" is consistent with an owned listing, a listing that expired, or empty-label buttons. This is a hypothesis, not confirmed.
- Localisation: Fab has a globe/language menu; one thread reports it displaying Arabic (https://forums.unrealengine.com/t/2573682, 2025-06) and the docs exist in many languages. Full language list NOT found. Button text is therefore likely translated → don't match by English label only; prefer role/data attributes or URL/API state.

## Q2 Extensions
AMO (searched "free games", "epic games claimer", "free game claimer"; ratings count / average / users):
- Free Game Claimer: Epic, Steam, GOG, Prime (slug free-game-claime-steam-epic): 186 / 4.95 / 4,880 users. Chrome listing "Free Game Claimer for Steam & Epic" (mndghaafpgiinfecbbbcppppiblmjepk). Press (TechSpot, TweakTown, Notebookcheck, Dexerto, TechPowerUp, Dec 2026) reports ~9,000 downloads since the 8 Dec public release. A Chrome rating around 4.4 (22 ratings) per press, uncertain.
- FreeKeep: Auto-Claim Free Steam Games: 3 / 5.0 / 309 (also on CWS).
- Freebie Claimer (Epic + Steam): 1 / 4.0 / 15. Single review wants automatic activation on list update or every few hours.
- Free Games Watcher (Steam, Epic, GOG), LootOps, Game Claim, CL4IMR, Lilium Game Claimer, Epic Free Games Claimer: 0 reviews, ≤6 users. Some of these are CWS too (game-claim, gamebuddy, free-games-watcher, lootops).
- Notifier/library tools (not claimers): Epic Free Games, Epic Free Games Notifier, Epic Games Library Viewer (10 / 3.0). Library Viewer reviews (2026) are all about Firefox Mobile showing an empty list. Mobile demand for Epic library views is real.

What users say (recent reviews of the main competitor, from AMO API, Aug–Dec 2026):
- Likes: runs on a schedule, closes the tab, "covers the big 3".
- Complaints: slow because it opens each store sequentially in tabs; a user asks for background claiming without tabs (one reviewer notes this would need a server); an Aug 2026 update broke the toolbar click on Firefox/Waterfox and was fixed in four days. Requests for auto-activation every few hours.
- No reviews on AMO mention cookie/session theft. One 1-star review had no text.
- Press coverage notes the competitor uses already-signed-in sessions and keeps codes for manual redemption when a CAPTCHA blocks a claim; a "Store changed" message at Epic checkout was fixed in 4.3.2. Claim of steam-score filter from 20–90%.
- I found no independent security audit and no reports of malicious claimers in this data. UNCERTAIN: absence of evidence only.

## Q3 Epic
- Add-ons need the base game: Epic's help states prerequisite content is required for related add-ons/DLC/bundles; only a gift-error article was found, not checkout wording for a free add-on (https://www.epicgames.com/help/c-32735058/c-36403860/a20574413). Exact free-claim checkout wording: NOT found. Suggest logging the unknown text and classing it as "requires base game" (skip, not error).
- Epic help has "Your account is unable to download any more free games at this time" (https://www.epicgames.com/help/c-202300000001645/c-202300000001672/a202300000009976?lang=en-US): a per-account limit, fix by waiting ~24 h and disabling VPN. Treat as "pause the store", not per-game failure.
- CAPTCHA: Epic has a help page for "can't complete purchases or claim free games because of a CAPTCHA error" (https://www.epicgames.com/help/c-202300000001639/c-202300000001736/captcha-a202300000017583). Frequency is not documented. We do not bypass it; show "needs manual claim".
- Mobile: Epic moved to weekly free mobile games in March 2025 (Thursdays; ~15:00 UTC). Android store is global, iOS only in the EU/supported regions; the mobile store is sideloaded; claiming needs login (https://store.epicgames.com/en-US/discover/free-games; https://www.androidauthority.com/epic-games-store-free-weekly-games-3537224). Sources are 2025; current 2026 schedule UNCERTAIN.

## Q4 Steam
- Generic wrapper message with several causes: missing base game for DLC/passes, client/session issues, regional pricing/availability mismatch, newly released titles, rate limiting/VPN, and Steam breaking web free-license adds (GitHub "AddFreeLicenseWorkaround", 2020–22, old). Sources: https://windowsreport.com/problem-adding-this-product-to-steam-account/, https://www.gamepressure.com/newsroom/error-while-downloading-split-fiction-friends-pass-there-was-a-pr/z27ab8. Mostly secondary and old: moderate confidence.
- Our case: "World of Warships — Starter Pack: Ishizuchi" is a DLC/in-game pack, probably needs the base game (UNCERTAIN, but the most common documented cause). The retried claim failed identically twice in the coordinator's log, so a retry loop wastes requests.
- No official limit on free licence adds found (a secondary guide mentions "too many requests"). UNCERTAIN.

## Q5 IndieGala
- Only anecdotal sources (Slickdeals, OzBargain, GOG forum). Freebies need a login; one user saw a freebie only after logging in and navigating from the homepage; social logins (Facebook/Google) sometimes fail.
- Already-owned freebies appear harmless; one commenter wrote "turns out I already had this". No official wording.
- The freebies.indiegala.com vs www session question: NOT found. UNCERTAIN; check cookie scope in the extension (likely `.indiegala.com`).
- Our log: "Not logged in" status. Coordinator's user logged in on the website but the run did not continue.

## Ranked suggestions
1. [bug risk] Fab: classify "no claim button" as a distinct outcome. Re-read the page: if the listing shows Download / a library-owned state / is expired, mark "already owned/unavailable" and don't report an error. Log the visible button labels (they are blank in the current log) and the listing's state attribute. Don't hard-match English text; Fab is localised.
2. [bug risk] Fab: select Personal by default; read the selected tier after choosing, since the dropdown has been seen reverting. Never require Professional (not claimable after Personal; UI has blocked it at times).
3. [bug risk] Fab: delay claims for a few minutes after the rotation time, and avoid the final minutes of a window. Known rotation glitches (late discount, cart errors on expired items). Retry once later instead of marking permanent failure. Skip bundles that show "Not Free".
4. [bug risk] Steam: treat "There was a problem adding this product" as non-retriable per item for the session (remember the id), and tag it "needs base game / unavailable". Optionally check the page for a "requires base game" notice before adding.
5. [bug risk] Epic: map "requires base game" checkout text to skip; map "unable to download any more free games" to a store-wide 24 h pause; treat CAPTCHA as "manual claim needed" and carry on. Log unknown checkout text.
6. [feature] IndieGala (and any store) not-logged-in: add a "Continue" / re-check action after login, or auto-detect login when the user returns to the tab, and a notification that links to the login page. (The user asked about this.)
7. [feature] Make mobile Epic claims (Android/iOS) separately toggled and note the regional restriction (already present as settings).
8. [feature] Reviewers of the competitor want background (tab-less) operation, speed, and more frequent automatic runs. Parallel or lighter-weight tab handling and a visible per-store progress may help; closing tabs promptly matters.
9. [privacy/safety] State clearly in the listing that no cookies or tokens leave the machine, and that CAPTCHA is never bypassed. No reviewer raised cookie theft, but press coverage emphasises "uses your logged-in sessions", so the point is worth stating.
10. [bug risk] Don't depend on one UI language: Fab has language switching; Epic and Steam are localised too. Prefer structural selectors and API/URL state over label text.
