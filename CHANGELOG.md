# Changelog

All notable changes to Free Game Claimer. Dates are added on release.

## [2.0.0] — Unreleased

> **Not released yet.** It's been tested against simulated store pages only, not with real accounts on the live stores.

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

## [1.0.0] — Unreleased

First version (never published): Epic, Steam, GOG, IndieGala and Prime Gaming claiming, a schedule, a Steam review filter, and a popup with history and settings.
