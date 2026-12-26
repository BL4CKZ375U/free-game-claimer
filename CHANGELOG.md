# Changelog

All notable changes to Loot Magpie (called Free Game Claimer until 2.1.0) are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). See *Versioning* in the README.

Every change adds a line under **Unreleased**. When a build is handed out, those lines move into a new version entry, and `package.json` gets the same version. The build refuses to run if the changelog has no entry for the current version.

## [Unreleased]

### Fixed
- Tests: `blanktab` could blank the claim tab after the claim had begun, and then failed on slow machines.

## [2.3.0] — 2026-12-27
### Added
- **A guide**: a two-minute video that shows every step and setting, and a page on the website with a short clip for each step. The popup links to it, in the welcome message and at the bottom of Settings. `npm run guide` renders it all again from the real popup.

### Changed
- The website says that the Chrome Web Store now has 2.2.3, under the new name.

## [2.2.3] — 2026-12-26

### Added
- The store screenshots in all 13 languages (`docs/store/<language>/`), made by `npm run store-assets`; the captions are in `tools/store-captions.json`.

### Changed
- The store screenshots no longer show the popup's row of store buttons, which Chrome's review can take for keyword stuffing.

### Fixed
- In Arabic, the Claimed tab showed the store's name in the middle of the date.

## [2.2.2] — 2026-12-26

### Added
- A 25-second promo video, on the website and for the Chrome Web Store, with the real popup and made-up games. On the website it plays by itself, muted. The website's popup picture now moves, and the README has an animation. `npm run video` renders them all again; the music is made in code.

### Changed
- **New logo**: a crowned magpie with a gold gem, on purple. The toolbar uses a close-up of its head, which stays readable at 16 px. The originals are in `docs/brand/`, and `npm run icons` makes every icon size from them.
- The website, README and store pictures use the new logo and its purple.

## [2.2.1] — 2026-12-26

2.2.0 was tagged but not published; everything in it is in this version.

### Changed
- **The repository, the website and the Firefox add-on ID have the new name too**: github.com/BL4CKZ375U/loot-magpie, bl4ckz375u.github.io/loot-magpie and `loot-magpie@bl4ckz375u.github.io`. The old addresses redirect. Firefox treats it as a new add-on, so a copy loaded for testing doesn't pass on its settings.
- Releases also send the name, texts, links and category to Firefox Add-ons.


## [2.2.0] — 2026-12-26

The extension has a new name: **Loot Magpie**. Only the name and the icon change: your settings, history and logins stay as they are.

### Added
- CONTRIBUTING.md: reporting problems, fixing translations and changing the code.

### Changed
- **New name: Loot Magpie** (in the stores: "Loot Magpie: Free PC Game Claimer"). Another extension with nearly the same name as Free Game Claimer made the two easy to mix up.
- **New icon**: a magpie with a coin.
- Release files are now called `loot-magpie-…zip`.
- Easier to find: the website has a sitemap, a description for search engines (schema.org) and a clearer title; the README starts with what it does, the install link and current pictures; new summary for Firefox Add-ons; the store screenshots show 2.1.0.
- Website: rewritten for 2.1.0, with every store, new popup images and Steam's account risk. It says which version the Chrome Web Store has while an update is in review. Its changelog page folds release candidates away. `npm run site` fails if a store is missing from it.
- Privacy policy: names the GamerPower list in the network lock, and IndieGala's wheel among the tabs that are scripted. Nothing changed in the extension.
- README: Firefox for Android isn't tested yet.
- The update test accepts settings added for new stores, as long as they're off and the user's own values are kept.
- docs/PUBLISHING.md: compare the Chrome dashboard's description with the listing texts before every release. Chrome rejected 2.1.0's listing for an outdated line there; the extension itself is unchanged.

## [2.1.0] — 2026-12-25

Everything from 2.0.2-rc.1 to rc.6 (2.0.2 wasn't released on its own) and 2.1.0-rc.1 to rc.9. Their entries below have the details.

### Added
- **itch.io**: finds paid games that are 100% off for a while and claims them. Off by default.
- **STOVE**: finds paid games that are free for a while and orders them, at a price of 0 only. Off by default.
- **IndieGala's daily Wheel of Fortune**: one free spin a day, as an option. Off by default.
- **More under Other stores**: VR, Humble Bundle, mobile and console giveaways, listed for you to claim yourself.
- **12 more languages** for the popup and notifications. Corrections are welcome.
- **A check once a week**, on a day and time you pick. A check missed while the browser was closed is made up for.
- **Claims are checked in your library**: a game counts as claimed only if it's really there, wherever the library can be read.
- A bar on the store page says what's needed during a security check, and the claim carries on afterwards.
- Epic games not sold in your region are skipped without opening a tab.
- After several successful claims, the popup asks once or twice for a rating in the Chrome Web Store.
- New site access is optional and asked for only when you switch on itch.io or STOVE.

### Changed
- **Steam is off by default on new installs**, and switching it on shows a warning: Steam's agreement bans automated tools, and Valve can restrict or close accounts for it. Existing installs keep their setting.
- When Epic says your account can't take more free games for now, automatic Epic claims pause for 24 hours.
- Other stores no longer lists key giveaways.

### Fixed
- Settings changed while a check was running weren't saved.
- A security check that keeps coming back, or that nobody answers, no longer holds up the other stores.
- A security check inside Epic's checkout gets the full 10 minutes.

## [2.1.0-rc.9] — 2026-12-25
### Fixed
- A security check that keeps coming back, or that nobody answers, no longer holds up the other stores: after three times the extension leaves that store for this check.

## [2.1.0-rc.8] — 2026-12-25
### Added
- `npm run live` (for maintainers): tries the built extension on the real stores, in a separate browser profile outside the repo.

### Fixed
- STOVE in a narrow window: being signed out wasn't noticed, as the page hides its "Log In" button there.

## [2.1.0-rc.7] — 2026-12-25
### Added
- **STOVE games are claimed automatically**, at a price of 0 only: the page's data, the final amount and the button must all say so. Your cart is never touched, and the library is checked afterwards. New optional site access: `https://store.onstove.com/*` (STOVE asks for access once more).
- Option under STOVE: "Agree to STOVE's order notes for me" (on by default, like Fab's). When off, the extension opens the order and waits for you to press the button.

## [2.1.0-rc.6] — 2026-12-25
### Fixed
- Epic claims paused for a day although the order had gone through: when Epic says "no more free games", your library is checked first. Finding the game there also ends a pause, and so does updating the extension.
- When a store answers with a web page instead of its list (as STOVE's bot check does), the message says so.

## [2.1.0-rc.5] — 2026-12-24
### Fixed
- An itch.io game whose earlier sale had ended was never claimed in a later sale. A game page that didn't load no longer counts as "not available".
- A daily or weekly check that was due while the browser was closed could be lost.
- IndieGala's wheel: a slow page no longer marks IndieGala as logged out.
- The pause after Epic's "no more free games" ends as soon as a claim works again.
- An itch.io game listed by both itch.io and Other stores is shown once. itch.io games that failed before are tried after the others.

## [2.1.0-rc.4] — 2026-12-24
### Added
- **IndieGala's daily Wheel of Fortune**, as an option under IndieGala (off by default, never switched on by the store's own switch): one free spin a day in a background tab, by clicking IndieGala's own button. It counts only once a fresh page shows the wheel as used. The prize is in the notification and the log, not in the claim history.
- **More under Other stores** (list-only): Meta Quest & VR, Humble Bundle, Android, iOS, PlayStation, Xbox and Nintendo Switch, from the same GamerPower feed. VR and Humble Bundle are on for everyone who uses Other stores; the rest are off until you pick them.
- **A weekly check**: once a week on a day and time you pick (Thursday by default, when Epic changes its weekly games).
- When Epic says an account can't take more free games for now, automatic Epic claims stop for 24 hours instead of trying the next game. **Claim now** still works.
- **STOVE, list-only** (off by default): paid games that are free for a while, with their end dates and a link. Games rated 19+ are skipped unless you switch that off. New optional site access, asked for only when STOVE is switched on: `https://api.onstove.com/*` (its public search, without cookies). Covers load from STOVE's image host.
- Store listing texts in 7 more languages (all 13 now), with itch.io; machine-assisted, to be checked by native speakers.

### Changed
- The "Rate" card doesn't send Edge users to the Chrome Web Store.
- A check that was due while the browser was closed is made up for a minute after it starts, also with "Also check when the browser starts" off.
- Other stores no longer lists key giveaways (a limited number of keys, usually for tasks or a newsletter).

## [2.1.0-rc.3] — 2026-12-24
### Added
- The Steam warning dialog from 2.0.2-rc.6, in all 13 languages.

### Changed
- Steam is off by default on new installs, and settings changed during a check are saved (both from 2.0.2-rc.6).

## [2.1.0-rc.2] — 2026-12-24
### Added
- The Steam warning from 2.0.2-rc.5, in all 13 languages.

### Fixed
- Popup: the buttons of the blue notes ("Welcome", "Updated to…") sit next to the text again instead of stacked below it.

## [2.1.0-rc.1] — 2026-12-24
### Added
- **itch.io, as a store of its own** (off by default): lists paid games that are 100% off for a while, with their end dates, and claims them into your library through itch.io's own "No thanks, just take me to the downloads" link and "Claim game" button. The price box and payment buttons are never touched, and a game counts as claimed only once itch.io says so. At most 10 games per check, with a pause after each claim.
- New optional site access, asked for only when itch.io is switched on: `https://itch.io/*` and `https://*.itch.io/*`, because every creator has a site of their own and claims happen there. The extension's background requests go to `itch.io` only (`connect-src`), and creators' sites open only in claim tabs. Covers load from `img.itch.zone`.
- **The popup, the notifications and the security-check bar in 12 more languages**: German, French, Spanish, Italian, Brazilian Portuguese, Polish, Russian, Turkish, Japanese, Korean, Simplified Chinese and Arabic (right to left). The browser's language decides; any other language gets English. Machine-assisted: corrections from native speakers are welcome. The activity log, the diagnostics and the CSV export stay in English, so that problem reports can be read.
- The diagnostics name the popup's language.
- Tests: `tests/locales.cjs` checks every message, its placeholders and plural forms in every language; `tests/languages.cjs` opens the popup in German, Russian and Arabic and looks for English leftovers and texts that don't fit.
- Docs: research on itch.io, STOVE (with an unconnected list parser in `tools/prototypes/`), Humble Bundle, Meta Quest, IndieGala's Wheel of Fortune, activating Steam keys, redeeming Prime codes on Microsoft and Legacy Games, running on a server (with an unpublished, untested Docker prototype in `tools/prototypes/server/`) and Microsoft Edge Add-ons, in `docs/research/`.

### Changed
- The status line shows the time of the next check ("next 18:30") when it's an hour or more away, instead of the hours left.

## [2.0.2-rc.6] — 2026-12-24
### Changed
- **Steam is off by default on new installs**, because its agreement bans automated tools. Existing users keep the setting they have.
- Switching Steam on first shows a warning that Valve can restrict or close the account, with **Cancel** and a red **Allow anyway**.

### Fixed
- Settings changed while a check was running weren't saved.

## [2.0.2-rc.5] — 2026-12-24
### Added
- A warning next to the Steam switch in Settings, and in the README: Steam's agreement bans automated tools, and Valve can restrict or close accounts for it. Nothing about how Steam works in the extension has changed.

## [2.0.2-rc.4] — 2026-12-24
### Added
- **A bar on the store page while it needs you.** During a security check, an age or PIN check, or a licence agreement, the claim tab shows "Free Game Claimer: please complete the security check on this page" at the top, also when the check is inside Epic's checkout. Clicks go through it, so it never covers the check. It goes away, with the ⚠ in the tab's title and the notification, once you're done.
- The extension's name and short description are translated for the browser's extension list and the Chrome Web Store: German, French, Spanish, Italian, Brazilian Portuguese, Polish, Russian, Turkish, Japanese, Korean, Simplified Chinese and Arabic. The popup and notifications are still in English.
- Translated long store descriptions (German, French, Spanish, Brazilian Portuguese, Japanese) in `docs/store-listing/`. They're machine-assisted and need a check by a native speaker.
- A small "Rate Free Game Claimer?" card in the popup, shown only after at least 5 games were claimed over at least a week, and only when nothing else needs you. "Not now" asks once more after 60 days; "Don't ask again" is for good. Nothing is sent anywhere. It stays off until the extension is in the browser stores.
- GitHub: when three or more people report a problem with the same store and version within 48 hours, an alert issue is opened that links to the reports.
- GitHub: comments on issues that look like "download this fix" malware scams are hidden as spam. Nothing is deleted, and they can be unhidden.
- docs/PUBLISHING.md: a staged Chrome rollout (10% first, possible above 10,000 users) and how to roll back.
- `npm test` fails if a translation lacks a text, is too long for the Chrome Web Store, or names a store.

### Fixed
- **Claims carry on after Cloudflare's full-page check.** The extension recognises that page in every language, not only English, waits for the store page to load again, and then starts the claim there. This now covers every store.
- A security check inside Epic's checkout really gets the full 10 minutes. The page around it used to give up after 4.
- A second security check during the same claim notifies you again.
- The English store description no longer names the stores in a row in its last line.

## [2.0.2-rc.3] — 2026-12-24
### Changed
- When Epic's region lookup fails, the activity log and the diagnostics say so, with the reason. Before, a failed lookup looked the same as "sold everywhere". The log never includes your country.

## [2.0.2-rc.2] — 2026-12-24
### Added
- **Epic games not sold in your region are skipped before a claim tab opens.** Until now the extension found out only on the game's page.
  - Epic is asked where each free game isn't sold and, only if one has such limits, which country you're connecting from. Both requests go to Epic without cookies, and the country isn't saved, logged or shown.
  - Such a game shows **Not available** and "Not sold in your region". It isn't counted as waiting and uses up no attempt. It's looked up again on every check, and **Try anyway** still opens its page, for example if your Epic account belongs to another country.
  - If Epic doesn't answer, the claim goes ahead as before. The weekly mobile games aren't covered: Epic's mobile list doesn't say which offer to look up.
  - No new permissions, sites or cookie use.
- Store image: a 1400×560 marquee (`docs/store/promo-marquee.png`, made by `npm run store-assets`) for the Chrome Web Store, used if the listing is featured. It leaves out the popup's row of store names.
- Update test (`tests/upgrade.cjs`, part of `npm test`): builds the last released version from git, fills it with a user's settings, claim history, codes and ignored games, updates it in place to the new build, and fails if anything was lost. Every release is checked this way before it reaches the stores.
- docs/PUBLISHING.md: what to do when the Release workflow can't create the tag because the workflow files changed after that version.
- Daily store check (`.github/workflows/canary.yml`, `npm run canary`): runs the extension's own store lookups against the live stores every day and fails when one no longer answers as expected, so a store change shows up before users report it. GitHub emails the owner when a scheduled run fails. Prime Gaming and Fab need a browser tab and aren't covered. Cloudflare blocks count as inconclusive, not as failures.
- docs/ROADMAP.md: future features, including new stores (Humble Bundle, itch.io claiming, STOVE, Meta Quest) and ideas from the competitor research.

### Changed
- GitHub Actions updated to their current versions (checkout and setup-node v7, upload-artifact v7, download-artifact v8, Pages v5), which run on Node 24. GitHub is retiring Node 20 for actions.
- Release workflow: **Run workflow** with a version tag now tags the newest commit of `main` that has that version, not simply the latest commit, so an earlier version can be released after work on the next one has started.

### Fixed
- Release workflow: **Run workflow** accepts the version with or without the leading "v" (`2.0.1` or `v2.0.1`). Typing `2.0.1` was refused before.
- `npm run build` and the update test work on Windows, which has no `zip` command.
- Roadmap: tested live, the library check after an Epic claim, a Fab claim, and **Allow all** on a fresh install.
- Privacy policy: explains that switching Prime Gaming on makes Chrome grant access to all of `www.amazon.com`, not only its sign-in pages, and what the extension uses it for. The access itself hasn't changed.

## [2.0.2-rc.1] — 2026-12-23
### Fixed
- **A game is "Claimed" only once it's in your library.** Stores sometimes report a successful claim that never reaches the library: the most common complaint about similar extensions. After a claim, the extension now checks:
  - **Epic:** reopens the game's store page in a background tab, read only, and looks for **In Library**. Epic's page can lag behind the order, so it looks twice, 15 s apart, before deciding.
  - **Steam:** its page script already refused a claim that wasn't in your library list; the claim is now also recorded as checked.
  - **GOG giveaway:** asks GOG's giveaway status, twice if needed.
  - If the store said yes but the library clearly says no, the game isn't marked claimed. The activity log says so, and the claim is retried under the usual rules.
  - If the library can't be read (logged out, store busy), the claim stands, marked as not double-checked. A failed check never undoes a claim.
  - Checked claims show **✓ Checked in your library** in the Claimed tab.
  - No new permissions, sites or cookie use: the checks reuse the library lookups the extension already makes.

## [2.0.1] — 2026-12-23

Everything from 2.0.1-rc.1 to rc.4, tested live in Chrome. Their entries below have the details.

### Added
- **"Claim free games automatically?"** After a check that leaves free games waiting, the popup asks once, with **Turn on and claim now**, **Not now** (asks again in 3 days) and **Don't ask again**.
- **Report a problem**: copies the diagnostics and opens an empty GitHub problem-report form. Nothing about you is put in the link.
- **What's new**: after an update, one dismissible line links to the changelog.
- **Send a test** notification under Settings → Notifications.
- Epic's holiday-sale **Mystery game** shows under **Upcoming**.
- A website with the privacy policy, support and changelog: https://bl4ckz375u.github.io/free-game-claimer/

### Changed
- New defaults for new installs: claiming automatically starts off (the popup offers it). Steam skips games with nudity or sexual content and games using generative AI, and includes DLC and soundtracks. GOG's marketing emails are turned off after a claim. Fab's licence agreement is accepted for you. Prime's GOG codes are kept for you to redeem. Existing installs keep their settings.
- Settings order: Schedule, Notifications, Stores, Data. The "needs access" box shows once, at the top.
- Store descriptions no longer list store names in a row (the Chrome Web Store rejected 2.0.0 for it).

### Fixed
- Epic checkout in all 16 of Epic's store languages, including reading the price in each, so a priced checkout is refused in any language.
- A repeated notification pops up again instead of silently replacing the old one. A notification that can't be shown is logged.

## [2.0.1-rc.4] — 2026-12-23
### Changed
- Store descriptions: the Chrome Web Store rejected 2.0.0 for "excessive keywords" (a list of store names in the description). The manifest description, the listing texts and the first screenshot's caption no longer list store names in a row; the long description names each store once, in a sentence about what it does there.

## [2.0.1-rc.3] — 2026-12-23
### Added
- Website on GitHub Pages (https://bl4ckz375u.github.io/free-game-claimer/): a landing page with install and support sections, the privacy policy and the changelog. The two policy pages are built from PRIVACY.md and CHANGELOG.md, so the text has one source. `npm run site` builds it, and `.github/workflows/pages.yml` publishes it. The store listings' homepage, support and privacy URLs point here.

- **Report a problem** (Claimed → Activity log): copies the diagnostics to your clipboard and opens a GitHub problem-report form for you to paste them into. Nothing is added to the link, so nothing about you leaves the browser unless you post it.
- **What's new**: after an update, the popup shows one dismissible line with a link to the changelog. Not shown on a fresh install, and not while the "Claim automatically?" question is showing.
- Issue forms on GitHub: problem report and feature request.
- A manifest guard in the tests (`tests/manifest-guard.cjs`): the build fails if it asks for a permission, a site or a network destination that isn't in `tests/manifest-baseline.json`. A new required permission would disable the extension for existing users until they accept it, and a new network destination would weaken the privacy lock, so either has to be a deliberate change.
- Website support section: answers about keeping the browser open, Epic logouts and security checks, and Firefox containers.

### Changed
- The manifest's homepage link points to the website.

### Fixed
- Epic checkout in other languages: signed-in accounts get Epic's pages in the account's language, whatever the link says. The labels now cover all 16 of Epic's store languages. The price check now reads "Total" in all of them (it knew only English, German and Italian), recognises "free" in each, and reads Arabic-script digits, so a priced checkout in any language is refused.

## [2.0.1-rc.2] — 2026-12-23
### Added
- **Send a test** under Settings → Notifications: shows a notification right away. If none appears, the note under it says where the system's notification setting is.
- Epic's holiday-sale **Mystery game** shows under **Upcoming**, with its unlock date. It's never claimed as such: once revealed, the real game is listed and claimed as usual. Mystery games were skipped before, so Upcoming stayed empty during Epic's holiday sale.
- Store icon `docs/store/icon-128.png`: 128×128, with the artwork at 96×96 and 16 px of transparent padding, as the Chrome Web Store asks. `npm run icons` makes it.

### Changed
- Settings order: **Schedule**, **Notifications**, then **Stores** and **Data**.
- The "need access to their websites" box shows once, at the top of the popup. Settings had a second copy.
- A notification that can't be shown is written to the activity log, and a repeated notification (for example two "Game claimed" in a row) pops up again instead of updating the old one silently.

## [2.0.1-rc.1] — 2026-12-23
### Added
- **"Claim free games automatically?"** When a check (from **Check now** or the schedule) leaves free games waiting while automatic claiming is off, the popup asks, with the number of games waiting:
  - **Turn on and claim now** switches it on and starts claiming.
  - **Not now** asks again in 3 days.
  - **Don't ask again** stops asking.
  - A scheduled check shows one notification when the question comes up, so you know to open the popup.

### Changed
- New defaults, for new installs only. An existing install keeps the settings it has.
  - Claiming automatically starts **off**: checks list the games, and the popup offers to turn it on. Settings now shows it as **Claim automatically** (it was "Only list games").
  - Steam: skip games with nudity or sexual content, skip games that use generative AI, and include DLC and soundtracks: all **on**.
  - GOG: turn off GOG's marketing emails after a claim: **on**.
  - Fab: accept Fab's licence agreement for me: **on**.
  - Prime Gaming: redeem GOG codes automatically: **off**. Codes are kept with a **Redeem** button.

## [2.0.0] — 2026-12-23

First release of 2.0.0: everything since 1.0.0, finished over 18 release candidates. Their entries below record each step.

> **Tested live** with real accounts in Chrome (in Firefox: the setup, login detection and an owned-game check):
> - Claims on Epic (checkout included), Steam, GOG and IndieGala.
> - Fab's $0 checkout and its licence agreement.
> - Owned-game detection, the "logged out" and **I've logged in, continue** flow, scheduled runs, early lists, the **Allow all** setup and the Done section.
>
> **Not tested live:**
> - Prime Gaming claiming (no Prime account; only the "no Prime membership" message).
> - Fab's hCaptcha prompt (no captcha came up). Both are covered by mocked tests.

### Stores
- **Epic Games Store:** the weekly free games (current and upcoming), 100%-off sales, and optionally the weekly Android and iOS games.
  - Claims go through the real checkout, which is never confirmed when it shows a price.
  - Add-ons that need a base game you don't own are marked unavailable.
- **Steam:** free-to-keep games, and DLC if you want them, with filters for reviews, adult content and generative-AI disclosures.
  - Refused licences and rate limits are recognised.
- **GOG:** the homepage giveaway and 100%-off games. An optional opt-out from GOG's marketing emails after a claim.
- **IndieGala:** freebies, with login detection from IndieGala's own page data.
- **Prime Gaming** (on Amazon Luna, regional sites included): claims for the destinations you choose. Codes are saved, and GOG codes can be redeemed automatically.
- **Fab:** the limited-time free Unreal Engine assets.
  - Claims go through the $0 checkout.
  - An optional setting accepts Fab's licence agreement for you. It's off by default.
  - Owned assets are recognised, and Fab's two-week rotation is handled.
- **Other stores** (Ubisoft, itch.io, Battle.net, EA): listed for you to claim yourself.

### Features
- Schedules: every 1, 3, 6 or 12 hours, daily at a chosen hour, at browser start, or manual only.
- A check looks up every store's list at once, and the popup shows the lists within seconds. Claims then go store by store, with pauses between claims (Epic 30–90 s, Fab 10–25 s) that count down live in the popup.
- Popup:
  - **Free now** shows only what's left to do; claimed and owned games move to a collapsed **Done** section.
  - **Upcoming**, **On other stores** and **Ignored** sections, store chips, a **NEW** tag, and **Claim now / Retry / Ignore** on each game.
  - A **Claimed** history with search and CSV export.
  - **Copy diagnostics**, which copies to your clipboard only.
- Store setup: switch on the stores you want, then **Allow all** asks once for all their sites.
- Logged out of a store: a **Log in** button, and **I've logged in, continue**, which checks that store again right away.
- When a page needs you (a security check, a licence agreement, a login), the tab comes to the front and waits up to 10 minutes.
- Notifications and a toolbar badge for claims, codes, and stores that need you.
- Firefox for Android (142 or newer).

### Reliability
- Retry rules per failure type: up to 3 attempts, then a fresh round after 24 h. Unavailable, not-free and refused items aren't retried. Closing a claim tab yourself doesn't count as a failure.
- A claim tab left blank by a cancelled page load is sent to the store again.
- Claim tabs are kept loaded when Chrome's Memory Saver is on.
- The test suite runs 30 scenarios against mocked stores, plus security and popup checks, on every push.

### Security and privacy
- No account, no servers, no analytics. A Content-Security-Policy lets the extension connect to the store sites only.
- Store scripts run only in tabs the extension opened. Websites and other extensions can't message it, and page scripts can't use popup commands or reach other tabs.
- Background requests carry no cookies, except the Steam and GOG checks of your own library.
- Site access only for the stores you switch on. No `cookies`, `tabs`, `webRequest` or history permission.
- See [PRIVACY.md](PRIVACY.md).

### Project
- MIT license.
- GitHub Actions: CI on every push, and a release workflow. A tag, or **Actions → Release → Run workflow**, creates the GitHub release and submits to the Chrome Web Store and Firefox Add-ons.
- Store listing texts and images in docs/; setup guide in docs/PUBLISHING.md.
- README: Fab is no longer marked experimental; Prime's untested status is noted.

## [2.0.0-rc.18] — 2026-12-23
### Added
- Release workflow (`.github/workflows/release.yml`): pushing a version tag runs every check and creates the GitHub release, with the Chrome and Firefox zips and the changelog section as notes.
  - Final versions are also submitted to the Chrome Web Store and to Firefox Add-ons (addons.mozilla.org), once each store's API keys are saved as GitHub secrets. Until then, that store is skipped with a notice.
  - Release candidates get a GitHub pre-release only.
- docs/PUBLISHING.md: one-time store setup, and how to release.
- docs/STORE-LISTING.md: the listing texts, the permission justifications and the privacy answers for both stores.
- Store images in docs/store/: four 1280×800 screenshots and the 440×280 promo tile. They're rendered from the real popup with made-up games, by `npm run store-assets`.
- LICENSE (MIT). The manifest links to the GitHub repo.

### Changed
- Firefox add-on ID is now `free-game-claimer@bl4ckz375u.github.io`, permanent for addons.mozilla.org. A Firefox test install from an earlier build is a different add-on: remove it first.
- README: install from the stores, from a GitHub release, or by building it yourself; new Releasing and License sections.

### Fixed
- Settings showed the word "null" under Stores once every switched-on store had site access (since rc.15).

## [2.0.0-rc.17] — 2026-12-23
### Changed
- Free Games tab: claimed games, and games already in your library, move from **Free now** to a collapsed **Done** section, newest first.
  - A game claimed during a check stays where it is until the check finishes, so the list doesn't jump while you watch.
  - The store chips (e.g. "Epic 5") count only games still to do.
  - When every current free game is done, an "All caught up" line says so.
  - The Claimed tab is unchanged: it keeps the full history.
- README describes the Done section.

## [2.0.0-rc.16] — 2026-12-23
### Changed
- Every store's list now shows in the popup as soon as it's found, within seconds of a check starting. Before, it showed only when that store's turn to claim came.
  - Claims still go store by store, in the same order, with the same pauses.
  - Prime and Fab are scanned in a claim tab: their lists update on their turn, and their previous scan stays listed until then.

## [2.0.0-rc.15] — 2026-12-23
### Changed
- Setting up stores: switching a store on no longer asks for site access straight away. The browser's prompt closed the popup, so you had to reopen it for every store.
  - Now you switch on all the stores you want, then click **Allow all** once. That's one browser prompt for every store's sites.
  - The button shows in a banner and at the top of the Stores settings, and names the stores still waiting.
- README, PRIVACY.md and docs/TESTING.md describe the new **Allow all** step.
- The pause between claims ("Waiting 69 s before the next Epic claim…") now counts down live in the popup.
- Tests: when a scenario fails and then passes on its rerun, the log of the failed attempt is printed. CI can also be started by hand.

## [2.0.0-rc.14] — 2026-12-23
### Fixed
- A claim could hang until it timed out after 2 minutes, with its tab left blank.
  - Cause: a claim tab is created blank and then sent to the store. On a slow or busy machine, the browser could finish loading the blank page after the store page had started loading, which cancelled the store page.
  - Now, until the page script has checked in, a claim tab that isn't loading and isn't on a store page is sent to the store again, up to 3 times. After the check-in the tab is never redirected, so logins and checkouts work as before.
  - Found by the new test suite on GitHub's slower machines. A new scenario (`blanktab`) recreates it.

### Changed
- Tests: the runner launches one browser at a time. A scenario that fails while others run gets one more run, alone, and the summary names it. GitHub runs scenarios three at a time again.
- Corrected the rc.13 notes: the side-by-side test failures were this bug, not a quirk of the test browser.

## [2.0.0-rc.13] — 2026-12-23
### Added
- The test suite is now part of the repo: 26 end-to-end scenarios against mocked store sites (no real store is contacted) and the security checks. Run it with `npm test`. Scenarios run three at a time, so a full run takes about 3 minutes.
- GitHub Actions runs the build, ESLint, the type check, Mozilla's add-on linter and the tests on every push and pull request.
- ESLint, with a rule that forbids building HTML from strings in the extension's code.
- Type checking of the plain JavaScript (`npm run typecheck`), with declarations for the page-script helper and stored data in `src/types.d.ts`. They stay out of the built extension.
- `npm run check` runs all of the above.

### Changed
- A check now looks up every enabled store's list at the same time, instead of one store after another. These are the background lookups only. Claims, scan tabs and the pauses between claims still happen one at a time, in the same order.
- Code layout: `stores.js` is split into one file per store (`src/stores/`). The background script's storage and claim-tab code moved to `src/background/`. Behaviour is unchanged.
- README: project layout updated; new Development section.
- Claim tabs are marked so that Chrome doesn't unload them to save memory (Memory Saver) while they work.

### Fixed
- One end-to-end scenario never ran: two scenarios had the same name, and the second replaced the first. The leftover copy is removed.

## [2.0.0-rc.12] — 2026-12-23
### Fixed
- IndieGala: you were reported as logged out while the freebies page showed your account.
  - The extension now trusts IndieGala's own server-written login flag (`userIsLogged`) and the page header over the "log in to add" button.
  - When the page still looks logged out, it reloads it once before giving up.
  - The log lists all three signals.
- Fab: an hCaptcha security check during the checkout went unnoticed. The extension kept pressing **Add to library** every 10 s until it timed out.
  - Now it presses it at most twice. If an hCaptcha frame is on the page and the order hasn't finished, it brings the tab to the front, asks you to solve the check and waits up to 10 minutes.
- Fab: when **Buy now** / **Add to cart** stay greyed out, the log says so, and the listing is checked again later. Before, it logged "No free claim button found" with blank labels. The button list in the log now includes real labels from anywhere on the page.
- Epic: the page header can briefly say "logged out" while the page loads. That alone no longer stops Epic claims: it has to say so for 5 seconds.
- Log lines that arrived at the same moment could overwrite each other, so one was lost. Log writes now happen one at a time.

## [2.0.0-rc.11] — 2026-12-21
### Added
- `docs/RESEARCH-2.md`: follow-up research from Fab's docs, the Unreal Engine forums and add-on store reviews.
- Fab: a 10–25 s pause between Fab claims, so a week with many free assets isn't bought in a quick burst. It only applies after an actual claim; assets you already own don't trigger it.

### Changed
- Closing a claim tab yourself no longer counts as a failed attempt. The log notes it, and the game is tried again on the next check. Before, three closed tabs meant waiting a day.

### Fixed
- Fab: right after Fab's fortnightly rotation, new free assets can still show their full price for a while. A check in that window used to mark the asset **Not free for you** for good. It is now checked again on later checks; nothing is bought in the meantime. A checkout that actually shows a price is still never confirmed.
- Epic: an add-on whose base game you don't own ("You must own the base game…") is marked **Not available** instead of failing and being retried every day. **Try anyway** is still there.

## [2.0.0-rc.10] — 2026-12-21
### Fixed
- Fab: assets already in your library weren't recognised. The claim failed with "No free claim button found on the page (buttons: , , , …)".
  - Fab now shows a **Saved in My Library** line with **View in Launcher** / **View in My Library** buttons, and these are recognised.
  - Before claiming, the extension also asks Fab's own data whether you own the listing (`/i/users/me/listings-states/<id>`, the request the page itself makes, on fab.com). An owned asset is marked "In library" and never re-bought.
  - If no claim button is found, the log lists the visible buttons' labels, aria-labels included, instead of blanks.
- Fab checkout: prices in more currencies are recognised (R$, zł, kr, CHF, Kč and others), so a non-zero price in any of them is never confirmed.
- Steam: "too many requests, try again later" is now treated as temporary and retried on a later check, instead of marking the game unavailable.
- The log now says why a store counts as logged out, e.g. "IndieGala's freebies page says you're logged out (the page header shows you as logged out)".

## [2.0.0-rc.9] — 2026-12-21
### Added
- **I've logged in, continue** button on the "You're not logged in" banner. After you log in on the store's site, it re-checks just that store straight away.
  - If a check is already running, the store is queued and re-checked at the end of that same run. You don't need to start a new check.
  - Previously the store was paused for automatic checks for 12 hours, until you clicked **Check now**, which re-checks every store.
  - The extension still never checks your login state in the background. It acts only when you tell it you've logged in.

### Changed
- Popup: on a game marked **Not available** or **Not free for you**, the button now reads **Try anyway** instead of **Claim now**. Automatic checks still skip those games. The button is a manual override.

## [2.0.0-rc.8] — 2026-12-21
### Fixed
- Fab: the claim stopped at Epic's checkout ("This is free. Add it to your library to get started.") and never clicked **Add to library**.
  - The checkout frame comes from Fab's own site (`www.fab.com/payment/web/purchase`, because Fab sets its purchase base URL to `/payment/web`), not from epicgames.com. The Fab script now runs in that frame.
  - Other www.fab.com frames are still ignored.
- Fab: if the checkout stalls, the log now names the frames on the page (host and path, no query strings).

## [2.0.0-rc.7] — 2026-12-21
### Fixed
- Fab: **Accept Fab's licence agreement for me** didn't work on the real site. The tab was flagged "Needs you" instead.
  - The agreement checkbox is now found through its `<label for>`, aria labels or nearby text.
  - **Accept** is now found inside any kind of dialog, including a `<dialog>` element with no role, and an Accept button disabled with `aria-disabled`.
  - If accepting still fails, the log says why, with a summary of the dialog's checkboxes and buttons and no page text. You then get asked to accept it yourself as before.

## [2.0.0-rc.6] — 2026-12-21
### Added
- Fab: a setting, **Accept Fab's licence agreement for me** (off by default). Fab shows its End User License Agreement once per account, before the first checkout.
  - When it's on, the extension ticks only the required agreement box and clicks **Accept**. Optional boxes such as news and offers are left alone.
  - When it's off, the extension brings the tab to the front, asks you to accept, and continues once you have.

### Changed
- Fab: other pop-ups are only dismissed with a plain **Continue**. The extension never clicks "Accept" or "I agree" on anything else for you.

## [2.0.0-rc.5] — 2026-12-21
### Fixed
- Fab: limited-time free assets are claimed again. Fab now sells them as a -100% sale, with **Buy now** instead of **Add to My Library**.
  - The extension clicks **Buy now**, waits for Epic's checkout and confirms **Add to library** only when the order shows as free ("This is free", $0.00). It then waits for "It's all yours".
  - A checkout that shows any price is never confirmed. The asset is marked "not free".
  - If no claim button is found, the log now lists the buttons the page shows.
- Steam: when Steam itself refuses a free licence ("Oops, sorry! … There was a problem adding this product to your Steam account", as with the World of Warships Starter Pack), the game is marked unavailable with Steam's message instead of being retried three times.

### Changed
- Fab claim tabs also accept Epic's checkout frame from www.epicgames.com. The extension already had access to that site for the Epic store, so turning on Fab asks for nothing new.

## [2.0.0-rc.4] — 2026-12-20
### Added
- Proper versioning:
  - SemVer in `package.json`, with release candidates numbered `-rc.N`.
  - Chrome shows the full version (e.g. `2.0.0-rc.4`) on `chrome://extensions`. Firefox shows the numeric `2.0.0`.
  - The popup's Settings tab and **Copy diagnostics** show the version.
- The build checks that `CHANGELOG.md` has an entry for the version being built.

## [2.0.0-rc.3] — 2026-12-20
### Fixed
- Chrome no longer shows "'externally_connectable' specifies neither 'matches' nor 'ids'" when the extension is loaded.

### Changed
- Removed the empty `externally_connectable` key. Websites and other extensions still can't message the extension, because it has no external message listener. The security tests check this.

## [2.0.0-rc.2] — 2026-12-20
### Fixed
- **Fab:**
  - The licence is now picked through Fab's current licence button, as checked on the fully rendered page.
  - A missing "Add to My Library" button is now a visible, retryable failure, not a silent "not available".

## [2.0.0-rc.1] — 2026-12-20

First release candidate of 2.0.0. Everything new since 1.0.0 is listed here.

> **Status:**
> - **Tested:**
>   - Live against the real store sites while signed out, in Chromium and Firefox 162: discovery for every store, plus every store's claim path up to the sign-in check.
>   - The full mocked claim suite and the security suite.
> - **Still to do before 2.0.0:** the logged-in checklist in [docs/TESTING.md](docs/TESTING.md).

### Stores
- **Epic Games Store:** weekly free games (current and upcoming), plus **100%-off sales** outside the weekly giveaway, plus the weekly **Android** and **iOS** games (optional).
- **Steam:** paid games that are 100% off ("free to keep").
- **GOG:** the homepage giveaway (claimed through GOG's own giveaway request) and 100%-off catalog games.
- **IndieGala:** freebies, claimed through IndieGala's own "add to library" request, with the page button as a fallback.
- **Prime Gaming:** moved to Amazon Luna, including regional sites (UK, DE, FR, IT, ES, CA, NL, BE, PL, SE).
  - Choose destinations: Amazon Games app, Epic, GOG, Microsoft, Legacy Games.
  - Codes for other stores are saved, and GOG codes can be redeemed automatically.
- **Fab** (Unreal Engine assets), experimental: limited-time free assets with the personal licence.
- **Other stores**, list only: free games on Ubisoft, itch.io, Battle.net, EA and DRM-free sites, from the GamerPower feed, with links.

### Features
- Schedules: every 1, 3, 6 or 12 hours, **once a day at a chosen hour**, only at browser start, or manual only.
  - The first automatic check runs 10 minutes after install.
- **Only list games** mode, with **Claim now / Retry / Ignore** on each game.
- **Ignore list**: ignored games are never claimed and can be unignored.
- Steam filters: minimum % positive reviews, minimum number of reviews, skip adult content, skip games with a generative-AI disclosure, include DLC and soundtracks.
- Popup:
  - *Free now / Upcoming / On other stores / Ignored* sections, store filter chips and a **NEW** tag.
  - **Codes to redeem** box: Copy, Redeem (GOG), Open, Done.
  - **Claimed** tab with search, monthly grouping and **CSV export**.
  - Activity log with **Copy diagnostics**, copied to your clipboard only.
- Notifications for claimed games, codes, new free games, login needed, and pages that need you (captcha, age or PIN gate, account linking).
- Toolbar badge: games waiting, codes to redeem, or **!** when a store needs a login or site access.
- Optional GOG marketing-email opt-out after a giveaway claim.
- **Firefox for Android** support (Firefox 142 or newer).

### Reliability
- Epic checkout accepts the current **Add to Library** button and the older **Place Order** flow.
- Epic claims are paced 30–90 s apart (optional) to avoid security checks.
- Visible-captcha and Cloudflare detection: the tab comes to the front, its title is marked **⚠**, and you have 10 minutes to solve it.
  - Epic's hidden background hCaptcha frame is ignored.
- Region-locked games, age and parental-PIN gates, and Epic `/site/` redirects are recognised.
- Steam: a free package that contains a paid game is skipped, and the age check is handled.
- Retry rules per failure type: up to 3 attempts, then a new round after 24 h. Unavailable, not-free and account-linking items aren't retried.
- After a store reports you logged out, automatic claims for it pause for 12 hours.

### Fixed during live testing
- **Steam:**
  - Steam's per-game review lookup now redirects to the store front. Reviews, AI disclosures, descriptions and "free until" dates now come from one batch lookup.
  - The age gate is passed automatically.
  - A missing app no longer hangs.
- **Prime Gaming:**
  - Signed out is detected in about 7 s; it used to take about 67 s and still report "ok".
  - "No Prime" is only reported for signed-in accounts.
  - Fails fast when Luna's page can't load.
- **Fab:**
  - Titles no longer carry "by <seller>".
  - Images and end dates are now filled in.
  - The free check uses Fab's own price data.
  - A missing listing answers in 1 s.
- **IndieGala:**
  - The correct product id is used.
  - A CSRF rejection no longer reads as "logged out".
  - A gone freebie is reported.
  - A failed scan no longer wipes the list.
- **GOG:** handles a giveaway that isn't preloaded into the page. IndieGala freebies are no longer listed twice under "Other stores".
- **Epic:** a Cloudflare check on a background lookup is logged and skipped. A "Just a moment" page gets 15 s to pass on its own before the tab asks for you.
- **Scheduling and claiming:**
  - "Check now" respects **Only list games**.
  - No double check at browser start.
  - A failed page scan shows as an error.
- **Windows and tabs:**
  - Bringing a tab forward no longer un-maximizes your window.
  - In minimized-window mode, the Prime account-linking tab stays open.
  - A solved captcha gets time to finish.
- **Popup and badge:**
  - The badge no longer counts Prime offers you switched off, and "!" clears after **Allow**.
  - The popup's Settings tab updates store status reliably.
  - Switching a store on sticks even if the popup closes during the permission prompt.
- **Housekeeping:**
  - Old "first seen" records are pruned.
  - A page frame named `content` can no longer break the page scripts in Chrome.
  - Firefox no longer warns about inactive windows.
- The Reset button says it keeps codes, which it does.

### Security and privacy
- **Never pays:** an Epic checkout with a non-zero total is refused (*Not free for you*).
- **Network lock:** a Content-Security-Policy allows connections to the store sites only. No analytics, telemetry or server exist, and none could be reached.
- Background requests carry no cookies and no referrer, except Steam and GOG library checks on their own sites.
- Page scripts can only send requests to the page's own origin.
- Store scripts are injected only into tabs the extension opens. There are no content scripts in your normal browsing.
- Messages:
  - Websites and other extensions can't message the extension.
  - Page scripts can't use popup commands.
  - Page scripts can't act for another tab or store.
  - Page scripts get no settings or history.
- Links from feeds and pages are checked: claim tabs open only https pages on the store's own domain, and the popup opens only https links.
- Page-script results, stored items and settings are validated and reduced to known fields.
- CSV export defuses spreadsheet formulas.
- Game codes are kept out of notes, logs and diagnostics.
- Only Epic and Steam access at install. Other stores ask for their own site when switched on. No `cookies`, `tabs` or `webRequest` permission.
- See [PRIVACY.md](PRIVACY.md).

## [1.0.0] — never published

First version (never published): Epic, Steam, GOG, IndieGala and Prime Gaming claiming, a schedule, a Steam review filter, and a popup with history and settings.
