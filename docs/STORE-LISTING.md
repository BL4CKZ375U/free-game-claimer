# Store listing texts

Paste these into the Chrome Web Store dashboard and addons.mozilla.org (AMO). Images are in [docs/store/](store/):

- `icon-128.png`: the store icon, 128×128 with 16 px of transparent padding (`npm run icons`).
- `screenshot-1.png` to `screenshot-4.png`: 1280×800 screenshots (`npm run store-assets`).
- `<language>/screenshot-1.jpg` to `screenshot-4.jpg`: the same four in the other 12 languages. Chrome: **Store listing**, pick the language, then **Localized screenshots**. AMO has one set for every language, so it gets the English ones.
- `promo-small.png`: the 440×280 small promo tile (`npm run store-assets`).
- `promo-marquee.png`: the 1400×560 marquee, used only if the Chrome Web Store features the listing. Optional; upload it under **Store listing → Marquee promo tile**.

## Video

`npm run video` renders the promo video (`loot-magpie.mp4`, 1920×1080, 25 s; it prints the folder). It isn't in the repository, only its smaller website copy is.

- Chrome Web Store and Edge: they take a **YouTube link** (Chrome: **Store listing → Promo video**), so upload it to YouTube first.
- AMO has no videos.
- YouTube title: `Loot Magpie: free PC games, claimed for you`. Description:

  > Loot Magpie is a free, open-source browser extension that finds PC games given away for free and claims them into your own accounts. No account, no servers, no tracking.
  >
  > https://bl4ckz375u.github.io/loot-magpie/
  >
  > The games in this video are made up.

### The guide video

`npm run guide` renders `guide.mp4` (1920×1080, about 2 minutes) for YouTube, and the website's clips. Don't use it as the Chrome Web Store's promo video: it shows the settings, which list store names in a row. YouTube title: `How to use Loot Magpie: every feature in two minutes`. Description:

> Install it, switch on your stores, and let it claim free PC games into your own accounts. Every step and setting of Loot Magpie, a free, open-source browser extension.
>
> The same guide with a clip for each step: https://bl4ckz375u.github.io/loot-magpie/guide/
>
> The popup is the real one. The games, the store and the code in it are made up.

## Name

Loot Magpie: Free PC Game Claimer

Chrome takes it from the manifest. The release workflow sends it to AMO (`tools/amo-metadata.mjs`). It was Free Game Claimer until 2.1.0.

## Short description

Chrome uses the manifest's description (at most 132 characters), which comes from `src/_locales/<lang>/messages.json` in 13 languages. AMO calls it the summary (at most 250 characters). In English:

> Finds free game giveaways and claims them into your own store accounts, using the logins already in your browser.

**Chrome Web Store keyword rule** (2.0.0 and 2.1.0 were rejected for it, "Yellow Argon"): never list store or brand names in a row, in the descriptions, the screenshots or the promo images. Name each store once, in a sentence that says what the extension does there.

AMO's summary is separate from the manifest, so it can say more (at most 250 characters):

> Claims free PC games for you. Finds the giveaways on your game stores, adds them to your own accounts with the logins already in your browser, and checks they arrived. No account, no tracking, open source.

AMO's tags come from a fixed list. Only **privacy** fits; the others would be misleading.

## Long description

> Never miss a free game again. Loot Magpie checks the stores you use for giveaways, and claims them into your own account with the logins already in your browser.
>
> **What it finds**
> • The weekly free games on the Epic Games Store, plus games a publisher made 100% off.
> • Games and DLC that Steam gives away to keep.
> • The giveaway on GOG's homepage.
> • Freebies on IndieGala.
> • Paid games that itch.io creators make free for a while.
> • Games included with Prime Gaming, if you're a Prime member.
> • Free Unreal Engine assets on Fab.
> • Giveaways on some other stores, listed for you to claim yourself.
>
> **How it works**
> • Checks on a schedule you choose (every few hours, daily, at browser start, or only when you click).
> • Lists the free games first, and asks whether you want them claimed automatically.
> • Claims one game at a time in a background tab, with pauses between claims so stores don't flag your account.
> • Asks for you only when needed: a login, a security check, or a licence agreement you haven't accepted.
> • Never confirms a checkout that asks for money.
> • Claimed games move to a Done list, and a searchable history keeps every claim. Export it as CSV.
>
> **Private by design**
> • No account, no servers, no analytics, no tracking.
> • Your logins, cookies and library never leave your browser. The extension talks only to the stores themselves and, if you switch on other stores, to a public list of giveaways.
> • Site access is asked for per store, and only for the stores you switch on.
> • Open source (MIT): github.com/BL4CKZ375U/loot-magpie
>
> Loot Magpie is not affiliated with any of the stores named here or their owners.

### Translations

Machine-assisted, so have a native speaker check each one before pasting it into the dashboard under its language: [German](store-listing/de.md), [French](store-listing/fr.md), [Spanish](store-listing/es.md), [Brazilian Portuguese](store-listing/pt_BR.md), [Japanese](store-listing/ja.md), [Italian](store-listing/it.md), [Polish](store-listing/pl.md), [Russian](store-listing/ru.md), [Turkish](store-listing/tr.md), [Korean](store-listing/ko.md), [Simplified Chinese](store-listing/zh_CN.md), [Arabic](store-listing/ar.md). From 2.1.0 on, the popup and notifications are in all 13 languages too.

**These texts describe 2.1.0** (itch.io): don't use them for a 2.0.x release.

## Category

- Chrome Web Store: **Entertainment**, or the closest match the dashboard offers.
- AMO: **Games & Entertainment**.

## Links

The website is on GitHub Pages, built from `site/`, PRIVACY.md and CHANGELOG.md (see PUBLISHING.md):

| Field | URL |
|---|---|
| Homepage (Chrome "Homepage URL", AMO "Homepage") | https://bl4ckz375u.github.io/loot-magpie/ |
| Support (Chrome "Support URL", AMO "Support site") | https://bl4ckz375u.github.io/loot-magpie/#support |
| Privacy policy | https://bl4ckz375u.github.io/loot-magpie/privacy/ |
| Bug reports (AMO "Support email" can stay empty) | https://github.com/BL4CKZ375U/loot-magpie/issues |

Chrome's **Official URL** is optional: it needs a domain verified in Google Search Console, so leave it empty.

## Chrome Web Store: Privacy practices tab

**Single purpose**

> Finds free game giveaways on the game stores the user switches on, and claims them into the user's own store accounts.

**Permission justifications**

| Permission | Justification |
|---|---|
| `alarms` | Runs the giveaway check on the schedule the user picks (for example every 6 hours). |
| `storage` | Keeps the user's settings, the list of current giveaways and the claim history on the device. |
| `notifications` | Tells the user when games were claimed, or when a store needs them to log in or solve a security check. |
| `scripting` | Runs the claim script for a store in the background tab the extension opened for that claim, and nowhere else. |
| Host permissions | Only the game stores' own sites, to read their giveaway lists and claim with the user's existing login. Epic and Steam are requested at install. Every other store is optional, requested only when the user switches it on. |

**Remote code:** No. All code is in the package. Nothing is downloaded or evaluated.

**Data usage:** don't tick any "collects" box. The extension collects and sends no user data. It reads the store pages in the user's own session, and that data stays on the device.

Certify all three statements: data isn't sold, isn't used for unrelated purposes, and isn't used for creditworthiness.

## AMO: extra fields

- **License:** MIT.
- **Privacy policy:** paste the text of PRIVACY.md.
- **Notes to reviewer:** the release workflow sends these with every version (see `tools/amo-metadata.mjs`). For the first manual upload, paste:

  > Source: https://github.com/BL4CKZ375U/loot-magpie. The files aren't bundled, minified or transpiled: they're the files in src/, copied by tools/build.mjs, which also writes the manifest. Build with Node 22: `npm ci && npm run build`; the output is in dist/firefox. Store scripts run only in tabs the extension opened for a claim. Nothing is sent anywhere but the stores themselves; see PRIVACY.md.
