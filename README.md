<img src="docs/brand/badge.webp" width="200" align="right" alt="Loot Magpie logo: a crowned magpie with a gold gem in its beak">

# Loot Magpie

A free, open-source browser extension that **finds free PC games and claims them automatically** into your own Epic Games, Steam, GOG, itch.io and other store accounts, using the logins already in your browser. No server, no account, no tracking.

It was called *Free Game Claimer* until version 2.1.0. Links to the old addresses are redirected here.

**[Add to Chrome](https://chromewebstore.google.com/detail/loot-magpie/njelcdflchkcmcnmfboanfplhhlklcik)** (also for Edge, Brave and Opera) · Firefox: in Mozilla's review · [Website](https://bl4ckz375u.github.io/loot-magpie/) · [Privacy](https://bl4ckz375u.github.io/loot-magpie/privacy/) · [Changelog](CHANGELOG.md)

<a href="https://bl4ckz375u.github.io/loot-magpie/#video"><img src="docs/brand/promo.webp" width="720" alt="Animation: Loot Magpie finds free games and claims them one after another. Click for the video with sound."></a>

**New to it?** [The two-minute guide](https://bl4ckz375u.github.io/loot-magpie/guide/) shows every step and setting, with short clips.

<p>
  <img src="site/img/popup-games.png" width="360" alt="The popup listing free games from several stores, each with a Claim now button">
  <img src="site/img/popup-claiming.png" width="360" alt="The popup during a check, waiting before the next claim">
</p>

## Stores

| Store | What it finds | How it claims |
|---|---|---|
| **Epic Games Store** | The weekly free games (current and upcoming), **100%-off sales** outside the weekly giveaway, and optionally the weekly **Android / iOS** game | Store page → **Get** → **Add to Library**. A checkout that asks for money is never confirmed |
| **Steam** | Paid games that are 100% off ("free to keep") | Adds the free license on the game's page (also handles the age check) |
| **GOG** | The homepage giveaway and 100%-off catalog games | GOG's own giveaway request, or **Add to library** on the game page |
| **IndieGala** | freebies.indiegala.com | IndieGala's own "add to library" request, with the page's button as a fallback |
| **itch.io** | Paid games that are 100% off for a while (up to 3 pages of itch.io's sales per check) | The creator's page → **No thanks, just take me to the downloads** → **Claim game**. At most 10 per check |
| **Prime Gaming** (Luna) | Games on the claims page, including regional sites (UK, DE, FR, IT, ES, CA, NL, BE, PL, SE) | Claims games for the Amazon Games app in place. Games that come as a **GOG / Microsoft / Legacy Games code** are claimed and the code is saved; GOG codes can be redeemed automatically |
| **Fab** (Unreal assets) | fab.com limited-time free assets | Picks the free personal licence and completes Fab's $0 checkout (never a priced one) |
| **STOVE** | Paid games that are free for a while | Orders them at $0 on the game's own page, and agrees to STOVE's order notes for you (an option; when off, it waits for you to press the button) |
| **Other stores** — *list only* | Free games on Ubisoft, itch.io, Battle.net, EA, Humble Bundle, Meta Quest and other VR, DRM-free sites, mobile and consoles, from the [GamerPower](https://www.gamerpower.com/) giveaway feed. You pick which | Lists them with a link. Claim them on the store yourself |

## Features

**Scheduling**
* Check every 1, 3, 6 or 12 hours, **once a day or once a week at a time you pick**, only when the browser starts, or only when you click **Check now**.
* The first automatic check runs 10 minutes after install, which gives you time to log in.
* **Claim automatically** starts off: checks list the free games, and each has a **Claim now** button. The first check that finds games asks once whether to claim automatically from then on (**Turn on and claim now**, **Not now**, or **Don't ask again**). The switch is in Settings → Schedule.

**Filters**
* Steam: minimum % of positive reviews, minimum number of reviews, skip games with nudity or sexual content, skip games whose developer disclosed **generative AI** use, and include or exclude DLC and soundtracks.
* Defaults for new installs: Steam skips games with nudity or sexual content and games that use generative AI, and includes DLC and soundtracks. Prime GOG codes are saved for you to redeem with one click.
* **Ignore** any game so it's never claimed (and unignore it later).
* Epic games not sold in your region are skipped without opening a tab. **Try anyway** still lets you claim one by hand.
* Prime Gaming: choose which destinations to claim (Amazon Games app, Epic, GOG, Microsoft, Legacy Games).
* Other stores: choose the platforms.

**The popup**
* **Free Games**: grouped into *Free now*, *Upcoming* and *On other stores*, with a **NEW** tag for games found in the last day. Claimed and already-owned games move to a collapsed *Done* section, so *Free now* shows only what's left to do. Each game has **Claim now / Retry / Ignore** buttons and can be filtered by store.
* **Codes to redeem**: Prime codes with **Copy**, **Redeem** (GOG, done for you) or **Open** (the store's redeem page), and **Done**.
* **Checked claims**: after a store reports a claim, the extension checks the game is really in your library: Epic by reopening the game's page (read only), Steam and the GOG giveaway from their library lists. If the store says yes but the library says no, the game isn't counted as claimed and is tried again later. If the library can't be read (for example you were logged out), the claim stands, marked as not double-checked.
* **Claimed**: your claim history grouped by month, with **search** and **CSV export**, plus an activity log and **Copy diagnostics** for bug reports. It copies to your clipboard only and leaves out cookies, account details and codes.
* Toolbar badge: a count of games waiting to be claimed, codes to redeem, or **!** when a store needs you to log in or allow access.

**Notifications**
* When games are claimed or a code is ready, and optionally when new free games appear.
* When a store needs a login, or a page needs you (a captcha, an age or parental-PIN gate, or Amazon account linking).

**Reliability**
* Epic claims are spaced 30–90 s apart (optional), which avoids most security checks.
* When a captcha or Cloudflare check appears, the tab comes to the front with a bar at the top saying what it needs, its title starts with **⚠**, and you get a notification. Solve it within 10 minutes and the claim carries on.
* Failed claims are retried up to 3 times, then again a day later. Region-locked, not-free and "link your account" items aren't retried.
* After a store reports you're logged out, automatic claims for it pause for 12 hours (or until you click **Check now**).
* GOG: switches off the marketing emails that claiming a giveaway signs you up for (on by default; can be turned off).

**Privacy and security** (details in [PRIVACY.md](PRIVACY.md))
* Local only: no server, no account, no analytics or telemetry. Nothing is ever sent to the developer or anyone else.
* No `cookies` permission: it can't read your login cookies or passwords, and your sessions never leave the stores they belong to.
* A Content-Security-Policy lets the extension connect to the store sites only, so the browser itself blocks every other destination.
* Store pages are scripted only in tabs the extension opens itself, never in your own browsing.
* Websites and other extensions can't talk to it. Links from feeds and pages are checked before anything opens.
* An Epic checkout that would charge money is never confirmed.
* Epic and Steam access is asked for at install. Other stores get site access only after you switch them on and click **Allow all**: one browser prompt for every store you picked, and only those stores' sites.

## Install

### From the browser's store (recommended)
* **Chrome, Edge, Brave, Opera:** [Loot Magpie in the Chrome Web Store](https://chromewebstore.google.com/detail/loot-magpie/njelcdflchkcmcnmfboanfplhhlklcik)
* **Firefox:** still in Mozilla's review; the link will be added here once it's approved.

Store installs update automatically.

### From a GitHub release
Each [release](https://github.com/BL4CKZ375U/loot-magpie/releases) has a zip for each browser.

**Chrome, Edge, Brave, Opera**
1. Unzip `loot-magpie-chrome-<version>.zip`.
2. Open `chrome://extensions` and turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select the unzipped folder.
4. Pin the extension and open it.

**Firefox (140 or newer; Firefox for Android 142 or newer, not tested there yet)**
* **Permanent install:** use the Firefox Add-ons listing. Firefox only installs add-ons signed by Mozilla for good.
* **Quick test:** open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `loot-magpie-firefox-<version>.zip`. It's removed again when Firefox restarts.
* Firefox Developer Edition and Nightly can also install the unsigned zip after setting `xpinstall.signatures.required` to `false` in `about:config`.

### Build it yourself
Node 22: `npm ci && npm run build` writes `dist/chrome`, `dist/firefox` and a zip for each.

If the popup says a store **needs access to its website**, click **Allow** (or **Allow all**, which asks once for every store still waiting).

## First run

[The guide](https://bl4ckz375u.github.io/loot-magpie/guide/) shows all of this on video. In short:

1. Log in to each store you use, in the same browser.
2. Open the popup → **Settings**. Turn on the stores you want (only Epic is on by default; Steam asks you to accept a warning first), then pick a schedule and filters.
3. Click **Check now**.

While claiming, store pages open in a background tab (or a minimized window, see Settings) and close again by themselves.

## Good to know

* **The browser has to be open** for scheduled checks to run.
* **Epic** sometimes demands a captcha, especially for many claims in a row. Solve it when the notification appears.
  If your Epic account has parental controls, you'll be asked for the PIN.
* **Prime Gaming** needs an active Prime membership. Prime claiming hasn't been tested live yet (no Prime account was available); report what you see with **Copy diagnostics**.
  Epic-destined Prime games need your Epic account linked on Amazon. If linking is needed, the tab stays open for you.
* **Fab** support is new and may need updates as the site changes. Fab uses your Epic account, but you have to sign in on fab.com itself; being logged in to the Epic store isn't enough. The first Fab claim shows Fab's licence agreement once: the extension accepts it for you (*Accept Fab's licence agreement for me*, on by default). Turn that off under Fab in Settings to accept it yourself.
* Store websites change their layouts. If a store stops working, **Claimed → Activity log** shows where it stopped, and **Report a problem** copies a report and opens a GitHub issue form for you to paste it into. The per-store logic lives in `src/content/<store>.js`.
* Automated claiming may go against a store's terms of service. Use it at your own discretion.
* **Steam in particular:** section 4.C of the [Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/) (September 2026) bans scripts, bots and other automation, and Valve may restrict or close an account for it without notice. That can apply to claims made with this extension, including the **Claim now** button. That's why Steam starts switched off on new installs and shows a warning before you can turn it on. If you don't want that risk, leave it off and claim its free games on Steam yourself.

## Versioning

Versions follow [Semantic Versioning](https://semver.org/): MAJOR for breaking changes, MINOR for new features, PATCH for fixes.
* **Release candidates** are numbered like `2.1.0-rc.1`, `2.1.0-rc.2`, … until one passes [docs/TESTING.md](docs/TESTING.md). It is then released as `2.1.0`. After a release: PATCH (`2.0.1`) for fixes, MINOR (`2.1.0`) for features, MAJOR for breaking changes.
* **The single source of truth** is `version` in `package.json`.
  * Browsers only accept numbers in a manifest's `version`, so the build writes the numeric part (`2.0.0`) there.
  * Chrome also gets the full name (`2.0.0-rc.4`), which shows on `chrome://extensions`.
  * The popup's Settings tab and **Copy diagnostics** show the version too.
* **Every change is logged** in [CHANGELOG.md](CHANGELOG.md), under *Unreleased* first. Before a build is handed out, those notes move into a new version entry and `package.json` is bumped to match.
  * `npm run build` fails if the changelog has no entry for the current version.

## Project layout

```
src/
  background.js          scheduler, the check run, claims, messages, notifications, badge
  background/storage.js  settings and state in local storage, the activity log
  background/tabs.js     claim tabs: opening them, injecting the page scripts, waiting for results
  stores.js              finds free games for each store (one file per store in stores/)
  stores/http.js         the only way the background talks to a store: https, store hosts, no cookies by default
  shared/constants.js    stores, site access, intervals, default settings
  content/common.js      helpers for the page scripts (wait, click, captcha detection, handshake)
  content/*.js           one script per store, injected only into tabs the extension opened
  popup/                 the popup UI
  types.d.ts             types for the type checker (not part of the built extension)
  icons/
tests/                   end-to-end scenarios against mocked stores, and the security checks
tools/build.mjs          writes the Chrome and Firefox manifests and zips
tools/make_icons.py      makes the icons from the logo in docs/brand/
docs/RESEARCH.md         what similar projects do, their open issues, and what was adopted here
CHANGELOG.md             changes and the full feature list per version
PRIVACY.md               what data stays where, and how that's enforced
```

## Contributing

Bug reports, translation fixes and code are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). If it saves you some clicks, a star helps others find it.

## Development

Node 22. `npm ci` installs the dev tools: ESLint, TypeScript (type checking only), web-ext and Playwright.

| Command | What it does |
|---|---|
| `npm run build` | Builds `dist/chrome`, `dist/firefox` and their zips |
| `npm run lint` | ESLint |
| `npm run typecheck` | Type-checks the JavaScript |
| `npm run lint:firefox` | Mozilla's add-on linter on the Firefox build |
| `npm test` | Runs every end-to-end scenario and the security checks in headless Chromium, after a build. No real store is contacted: every store site is mocked. It also installs the last released version, fills it with saved data, updates it to this build and checks nothing was lost. `npm test -- fab epic` runs only those |
| `npm run check` | All of the above, in order |
| `npm run canary` | Checks the live stores still answer the way the extension expects (Epic, Steam, GOG, IndieGala, other stores). Runs daily on GitHub as **Store check**; a failed run emails you |

The first time, Playwright needs its Chromium: `npx playwright install chromium`.
Scenarios run three at a time (`FGC_TEST_JOBS=1` for one at a time). A scenario that fails while others run gets one more run, alone, and the summary names it, so flakiness is never hidden.
GitHub Actions runs `npm run check` steps on every push and pull request.

## Website

https://bl4ckz375u.github.io/loot-magpie/: the landing page, [privacy policy](https://bl4ckz375u.github.io/loot-magpie/privacy/) and changelog, published by GitHub Pages from `site/` (`npm run site` builds it). See [docs/PUBLISHING.md](docs/PUBLISHING.md).

## Releasing

A tag push (`git tag v2.0.0 && git push origin v2.0.0`), or **Actions → Release → Run workflow** on GitHub, runs every check, creates the GitHub release with both zips, and submits the version to the Chrome Web Store and Firefox Add-ons. Setup and details: [docs/PUBLISHING.md](docs/PUBLISHING.md). Store texts and images: [docs/STORE-LISTING.md](docs/STORE-LISTING.md), [docs/store/](docs/store/).

## Roadmap

What's planned and what's waiting on whom: [docs/ROADMAP.md](docs/ROADMAP.md).

## License

[MIT](LICENSE).

## Credits

The feature set and many store quirks come from studying similar open-source projects and their issue trackers. See [docs/RESEARCH.md](docs/RESEARCH.md). No code was copied from them.
