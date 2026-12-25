# Privacy and security

Free Game Claimer is a **local-only** extension. It's built so you can trust it with browser sessions that are logged in to your game stores.

## The promise

* **Nothing leaves your browser.** There's no server, no account, no analytics, no telemetry, no crash reporting, no update pings and no remote configuration. The developer receives nothing, ever.
* **It never touches your login cookies or passwords.** The extension has no `cookies` permission. Store login cookies (such as Steam's `steamLoginSecure`) are HttpOnly, so no script can read them. The browser attaches them only to requests sent to the store that set them.
* **Diagnostics stay with you.** **Copy diagnostics** puts a text report on your clipboard and nowhere else. Game codes and URL query strings are removed from it. You decide whether to paste it anywhere. **Report a problem** copies the same report and opens GitHub's empty issue form: nothing is added to the link, and nothing is posted unless you paste it and submit.
* **Your data stays in the browser's local extension storage.** That covers settings, the list of games, your claim history, Prime codes and the activity log. **Settings → Reset** clears it, and uninstalling the extension removes all of it.

## Which sites it talks to, and why

| Site | Why | Sends your store cookies? |
|---|---|---|
| Epic (store.epicgames.com, epicgames.com and Epic's feed hosts) | List free games; check where they're sold and, if one has limits, which country you're connecting from (Epic works it out from your connection; it's compared, then dropped, never saved or logged); claim games in a tab | Only in the claim tab, which is a normal store page |
| Steam (store.steampowered.com, api.steampowered.com) | List free games, reviews, AI disclosures; claim in a tab | Only to `store.steampowered.com/dynamicstore/userdata` (to know which games you already own) and in the claim tab |
| GOG, IndieGala, itch.io, Prime Gaming / Luna, Fab | Only if you switch the store on | Only in that store's claim tab (for Fab, also Epic's checkout frame inside it), plus GOG's own giveaway-status check on gog.com |
| api.onstove.com (STOVE) | Only if you switch *STOVE* on | Never (public search, requested without cookies, always with the country set to US, wherever you are) |
| store.onstove.com (STOVE) | Only if you switch *STOVE* on | Only in the claim tab, to order a game at a price of 0. It never touches your cart, and reads no account details |
| gamerpower.com | Only if you switch on *Other stores* | Never (public feed, requested without cookies) |
| The stores' own image servers | Cover images in the popup | The extension adds nothing. Images load with no referrer. Like any web page, the browser may attach that store's own cookies to its own image server, and nothing goes to anyone else |

Every other background request is made **without cookies** (`credentials: 'omit'`) and **without a referrer**.

## How this is enforced, not just promised

1. **Content-Security-Policy network lock.** The manifest's CSP has `connect-src` set to the store sites and the GamerPower giveaway list (used only if you switch on *Other stores*). The browser itself refuses any request from the popup or background to another host, so the extension *cannot* send data to an analytics service, a server or an attacker. Adding such a host would mean changing `tools/build.mjs`, where it would be visible in review.
2. **Request allowlist in code.** Every background request goes through one function that refuses any non-https URL or any host outside that same list. Cookies are only included where a store requires them to read your own library.
3. **Same-origin page requests.** The page scripts can only make requests to the same store page they run on. A request to any other origin is refused before it's sent. This means a page's cookies or CSRF tokens can't be carried to another site.
4. **Scripts only in its own tabs.** There are no static content scripts. Store scripts are injected only into tabs the extension opened for a claim (or, for Epic, to check a claimed game's page right after the claim, and for IndieGala's wheel, if you switch it on). Your own browsing on the stores is never scripted, read or recorded.
5. **Locked-down messaging.** Websites and other extensions can't message it: it registers no external message or connection listener, so anything they send is dropped. Within the extension, only the popup can change settings, start runs or reset data. A page script can only talk about its own claim tab, and only from that store's own pages. Embedded third-party frames are ignored.
6. **No untrusted links are opened or scripted.**
   * Game links from feeds and store pages are checked: a claim tab only ever opens an https page on that store's own domain.
   * The popup only opens plain https links, never `javascript:`, `data:` or `file:` URLs.
   * Redeem links for codes are limited to known redeem pages.
7. **Untrusted text is never treated as code.**
   * The popup builds everything with `textContent`, never `innerHTML`.
   * Page-script results are reduced to known fields and lengths.
   * Settings are checked against the known keys and value types.
   * CSV exports defuse spreadsheet formulas, so a game title can't run code in Excel.
   * There's no `eval` and there are no remote scripts.
8. **Minimal permissions.**
   * Granted: `alarms`, `storage`, `notifications`, `scripting`, plus site access to Epic and Steam.
   * Asked for only after you switch a store on and click **Allow** / **Allow all**: site access to those stores, and nothing else.
   * Amazon, only if you switch Prime Gaming on: the extension asks for Amazon's sign-in pages (`www.amazon.com/ap/`), but the browser grants access per site, so it gives access to all of `www.amazon.com`. The extension uses it only in the Prime tab it opened itself, to notice from the page's address that Amazon wants you to sign in. It then stops. It doesn't read what's on the page or what you type, and it never runs in your own Amazon tabs.
   * itch.io, only if you switch it on: every creator has a site of their own (`name.itch.io`), so claiming needs access to all of `itch.io` and `*.itch.io`. The extension opens a creator's site only in a claim tab, for a game it listed. Its background requests go to `itch.io` itself, without cookies.
   * Not requested: `tabs`, `cookies`, `webRequest`, `history`, `<all_urls>`, or access to any other site.
9. **No web-accessible resources**, so websites can't detect or probe the extension. The one exception is a claim tab that needs you: the bar it shows there is part of that page, and says nothing about you.

## What the page scripts do read

To claim a game, the page script in the claim tab reads what a normal click would use:
* **Steam:** the CSRF `sessionid`, from the page's own free-license form or the `sessionid` cookie. It's sent back only to `store.steampowered.com` in the same request the page's own button makes.
* **IndieGala:** the CSRF token, sent only to `indiegala.com` in the page's own "add to library" request. The daily wheel (off unless you switch it on) opens IndieGala's showcase page in a tab of its own and clicks the wheel's button; the script reads only whether you're logged in, whether the wheel is ready, and the prize's name.
* **Prime Gaming:** game codes shown after claiming. They're saved only to local storage, shown in the popup, and (if you enable it) typed into GOG's redeem page.

These values never leave the store they came from.

## Reporting a security problem

Please open a GitHub issue without exploit details, or contact the repository owner privately. Don't include cookies, codes or account details in reports. **Copy diagnostics** already leaves them out.
