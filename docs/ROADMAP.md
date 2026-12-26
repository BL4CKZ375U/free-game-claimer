# Roadmap

What's left to do, so the owner and contributors can follow along. Finished work moves to [CHANGELOG.md](../CHANGELOG.md).

## Next, in this order

1. Chrome approves 2.2.3 (the new name, Loot Magpie, and everything in 2.1.0); then set `chromeVersion` in `site/links.json`, which takes the note off the website. Paste the renamed description into the dashboard in every language.
2. Firefox approves 2.2.3, a new listing with the new ID. The old listing, Free Game Claimer, is deleted by hand.
3. Put the Firefox link on the website, in the README and in the "Rate" card.

## Owner steps (store publishing)

- [x] Chrome Web Store: resubmit 2.0.1 (2.0.0 was rejected for keyword lists in the description)
- [x] Chrome Web Store: 2.0.1 approved, [listing](https://chromewebstore.google.com/detail/loot-magpie/njelcdflchkcmcnmfboanfplhhlklcik) public
- [ ] Firefox Add-ons: wait for the first review, then share the listing link
- [x] Firefox Add-ons: create an account, submit 2.0.1 by hand ([PUBLISHING.md](PUBLISHING.md))
- [x] GitHub releases `v2.0.1` and `v2.1.0`
- [x] Save the store API keys as repo secrets, so releases from 2.1.0 on reach the stores automatically

## Extension

- [x] Check the library after a claim (2.1.0)
- [x] Steam: off by default, with a warning before it's switched on (2.1.0)
- [x] A weekly check, and making up for checks missed while the browser was closed (2.1.0)
- [x] Pause Epic for a day when it refuses more free games, after checking the library (2.1.0)
- [x] Chrome Web Store link on the website, in the README and in the "Rate" card (2.1.0)
- [ ] The same for Firefox, once it's approved (`site/links.json`, `REVIEW_URLS`)
- [x] Daily store check in CI: catch store site changes before users do
- [x] Translations: the store listing (2.1.0). The long texts need a native check and are pasted into the store dashboards by hand
- [x] Translations: the popup, the notifications and the security-check bar (2.1.0). They need a native check too
- [ ] Native speakers check the 12 translations: popup, store name and description, long store texts
- [ ] Ideas from user requests: filters for other stores, a minimum normal price, Firefox for Android ([research](research/user-requests.md))

## Future features (not scheduled yet)

### New stores
- [x] Humble Bundle and Meta Quest & VR giveaways, listed under Other stores from GamerPower's feed (2.1.0). It has few of them; no better public list was found ([research](research/more-sources.md))
- [ ] Later: claiming on Humble Bundle. Its robots.txt forbids automated tools and there's no list of giveaways; list them from another source. If claiming is ever built: off by default, behind the red "Allow anyway" warning Steam has ([research](research/humble-bundle.md))
- [x] itch.io: list and claim paid games that are 100% off (2.1.0).
- [x] STOVE: list its limited-time free games (2.1.0)
- [x] STOVE: claim them at $0, with an option to agree to its order notes (2.1.0; [research](research/stove.md)). Confirmed live: 4 games claimed and in the library
- [ ] Later: claiming on Meta Quest. Meta's terms forbid automated access (accounts can be disabled) and there's no public list of offers; list them from another source. If claiming is ever built: off by default, behind the same warning ([research](research/meta-quest.md))

### Seen in a similar extension, missing here
From the competitor research in December 2026 (ideas only; their code is GPL and isn't copied).
- [x] IndieGala's daily Wheel of Fortune: opt-in, off by default (2.1.0; [research](research/indiegala-wheel.md))
- [x] Researched and skipped: activating Steam keys automatically ([why](research/steam-keys.md)), and redeeming codes on Microsoft and Legacy Games ([why](research/prime-code-redeeming.md)). Copy and Open stay
- [x] A banner on the store page during a security check, and resuming the claim after Cloudflare reloads the page (2.1.0)
- [x] Skip Epic games not sold in your region before opening a claim tab (2.1.0)
- [x] Release safety: a test that updates from the last release with real saved data
- [x] Release safety: a staged Chrome rollout (10% first) with rollback steps ([PUBLISHING.md](PUBLISHING.md))
- [x] GitHub automation: an alert issue when several problem reports name the same problem, and hiding scam "download this fix" comments
- [x] A gentle "rate us" prompt after several successful claims (2.1.0; in Firefox and Edge off until `REVIEW_URLS` in `src/shared/constants.js` has their links)
- [ ] A way to run it on a server (Docker): researched, the prototype was never run; decide after a trial at home ([research](research/server-mode.md))
- [ ] Publishing on Edge Add-ons: the steps and a draft release job are ready ([research](research/edge-addons.md)); needs a Partner Center account and native checks of the listing translations

## Testing

`npm run live` tries a build on the real stores in a browser of its own.

- [x] The library check after an Epic claim, live (2.0.2-rc.1)
- [x] A Fab claim, live (December 2026)
- [x] An itch.io claim with its library check, live (2.1.0-rc.1)
- [x] STOVE claims with their library check, live (2.1.0-rc.7)
- [x] The **Allow all** setup on a fresh install (Chromium, all 7 stores, December 2026)
- [x] Steam, GOG, IndieGala, itch.io, Fab and Other stores in one signed-in check, live (2.1.0-rc.8)
- Epic can't be tested that way: its security check refuses the test browser. It's tested in an everyday browser instead
- [ ] IndieGala's wheel: a spin by the extension itself (so far only "already spun today")
- [ ] Prime Gaming with a Prime account (only mock-tested so far)
- [ ] Fab's hCaptcha prompt, live

## Project

- [x] Move the GitHub Actions to versions that don't run on Node 20 (deprecated by GitHub)
- [x] Store extras: a 1400×560 marquee image (`docs/store/promo-marquee.png`)
