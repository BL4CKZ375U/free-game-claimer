# itch.io: claiming 100%-off games

Checked 24 December 2026, signed out, with a small number of plain page requests. During itch.io's Winter Sale, so there were more offers than usual.

**Recommendation: build, in two steps.** First list the games from itch.io itself (S). Then claim them in a tab (M), once the signed-in steps below are confirmed. Off by default, like the other optional stores.

Labels: **Seen** = read on itch.io. **Reported** = another source says so. **Inferred** = needs a login to confirm.

## Confirmed with a signed-in claim (2026-12-24)

One 100%-off game ($1.00, now $0.00) was claimed by hand, step by step, with the owner's OK. Everything marked "Reported" below about the claim box and the owned marker is now **seen**:

1. `/<game>/purchase`: the price field says `$0.00`; the link to click is `a.direct_download_btn` ("No thanks, just take me to the downloads"). It has no `href`, so it must be clicked.
2. `/<game>/download/<key>`: `.claim_to_download_box` holds a small POST form with one button, "Claim game". No email, captcha, newsletter or agreement was asked for.
3. After the click: the box is gone and `.global_flash.notice` says "The game is now linked to your account".
4. The game page then shows `.purchase_banner` ("You own this game") with `.ownership_reason` ("Claimed … ago"). The "Download or claim" button **stays**, so check the banner before claiming.
5. The game is listed on `https://itch.io/my-purchases` (`.game_cell`).
6. Signed out, `/my-purchases` goes to `/login`, which can show a Cloudflare check.

The extension's own claim was then confirmed live with 2.1.0-rc.1 ("Checked in your library"). Chrome's prompt says: "Read and change your data on all itch.io sites and itch.io".

Still open: other languages, and Firefox's wording for `*.itch.io`.

## Is there anything to claim?

Yes, always during a big sale.

- **Seen:** the first page of [sales with 90% off or more](https://itch.io/sales?min_discount=90) had 36 entries: 6 paid games at 100% off, plus asset packs, always-free games and 90% offers. The filter counted 903 games at 90% or more; how many of those are at 100% isn't known.
- **Seen:** [garagemonke.itch.io](https://garagemonke.itch.io/) had Rulebound, normally $1.00, at 100% off until 31 December 2026, 17:00 UTC.
- **Seen:** [GamerPower's feed](https://www.gamerpower.com/api/giveaways?platform=itchio&sort-by=date), used today, listed 3 itch.io games. One dated from January 2023.
- The games are mostly small and cheap ($1 to $4 in the ones looked at). Not measured: how many appear outside sale seasons.
- Some "limited" sales are very long: [PAPERENTS](https://hell0-dirtty-games.itch.io/paperents) is at 100% off until June 2027.

## What "claim" means

- **Seen:** a creator sets the sale's rate to 100% to make a game temporarily free ([docs](https://itch.io/docs/creators/sales)).
- **Reported:** itch.io's admin says the creator chooses between *claimable* (added to your library, with future updates) and *download only*. Claiming never gives Steam keys. ([forum, about 6 years old](https://itch.io/post/1270288))
- **Seen:** the main button said **Download or claim** on all 8 games checked that were in a 100% sale (6 paid, 2 always free). [An always-free game](https://shattered-pixel.itch.io/shattered-pixel-dungeon) that was also in a sale said **Download Now**.
- **Reported:** the [ItchClaim](https://github.com/Smart123s/ItchClaim) project treats any other text than "Download or claim" as not claimable. No download-only 100% sale turned up here to compare.

## Where the list comes from

| Source | Useful for | Limits |
|---|---|---|
| `https://itch.io/sales?min_discount=90` | **Best list.** Title, link, image, price, discount, sale link, game or asset pack | No end date or normal price. 36 per page, at most 28 pages |
| `https://itch.io/s/<id>/<slug>` (the sale's page) | End date (UTC), discount, the games in it. For a one-game sale also current and normal price in cents | One request per sale |
| `https://itch.io/games/on-sale.xml` | All fields in one feed: `price`, `fullPrice`, `discountpercent`, `saleends`, `currency` | Sorted by popularity, 36 of 10,304 results per page. Two pages had 4 paid games at 100% off |
| `https://<creator>.itch.io/<game>/data.json` | `price`, `original_price`, sale rate and end | On the creator's subdomain, so it needs the wide permission |

All were **seen** working without a login. `min_discount=100` answers HTTP 400. Combining filters (such as games only *and* 90%) asks for a login "to prevent bad bots from abusing the site", so use one filter and sort out the rest ourselves.

No region field was seen. Prices came in several currencies ($ and €).

### Telling offers apart

| Kind | How it looks in the list |
|---|---|
| Paid game at 100% off | Price `$0` or `0€`, tag `-100%` |
| Always "name your own price" | **No price shown**, even with a `-100%` tag. In the feed, `fullPrice` is `$0.00` |
| Asset pack, tool, book | Tooltip says "for this asset pack" instead of "for this game" |

The prototype keeps only the first kind. The second kind can also say "Download or claim", but stays free after the sale.

## Claiming

1. Open `https://<creator>.itch.io/<game>`. **Seen:** the page script contains `actual_price` (0) and `min_price` (the normal price in cents, above 0).
2. Go to `/<game>/purchase`. **Seen:** it says "All purchases are 100% off until …", and has a link **No thanks, just take me to the downloads** (`.direct_download_btn`). It also has a price box, amount buttons, and PayPal and card buttons.
3. Click only that "No thanks" link. **Reported:** it asks `/<game>/download_url` for a personal download page.
4. **Reported:** a signed-in download page of a claimable game has a claim box (`.claim_to_download_box`) with a form. Submitting it adds the game to the library. No box means it isn't claimable.

Steps 3 and 4 come from [ItchClaim's source](https://github.com/Smart123s/ItchClaim/blob/master/ItchClaim/ItchUser.py) (MIT; read for the facts, no code used). They weren't tried.

**Being certain it's free.** Continue only if all are true: `actual_price` is 0, `min_price` is above 0, the sale rate is 100, and the sale hasn't ended. Never type in the price box, and never touch `.add_btn` or `.checkout_btn`. The "No thanks" route doesn't go through payment. If that link is missing, stop.

| Situation | Sign | Basis |
|---|---|---|
| Already owned | `.ownership_reason` on the game page | Reported |
| Not logged in | A "Log in" link in the header; `"logged_in":false` on the purchase form | Seen signed out |
| Not claimable | No claim box on the download page | Reported |
| Email | The purchase page's email box belongs to the payment form; the "No thanks" route shouldn't need it | Inferred |
| Security check | Cloudflare blocked `itch.io/login` for a plain request (403, "Just a moment…"). Not tested further | Seen |

Game pages carry a language setting, so button text may be translated. Use the page's data and element classes first, and text only as a hint.

## Checking the library

Reload the game page in the claim tab and look for `.ownership_reason`, or open `https://itch.io/my-purchases` in a tab. Both are **reported**, not seen. Neither needs cookies on a background request.

## Sites and permissions

Every creator has their own subdomain, so claiming can't be done with one fixed address.

| Option | Site access | Gives |
|---|---|---|
| A. List only | `https://itch.io/*` | Better list with end dates; you claim it yourself. No access to creators' pages |
| B. Claim (needed for automatic claims) | `https://*.itch.io/*` (this includes `itch.io`) | Automatic claims |
| C. Ask per creator | `https://<creator>.itch.io/*` each time | A prompt and a click for every new creator, so not automatic |

- `itch.io/game/purchase/<id>` was **seen** redirecting to the creator's subdomain, so option A can't claim.
- As an optional permission, B doesn't change the install prompt. The prompt when switching the store on would cover all itch.io sites. [Chromium's code](https://chromium.googlesource.com/chromium/src/+/HEAD/extensions/common/permissions/permission_message_util.cc) turns such a pattern into `*.itch.io`; the wording is noted at the top.
- The CSP `connect-src` only needs `https://itch.io`: all background requests stay there. The build currently copies every store origin into it, so it would need an exception.
- `isStoreUrl` compares exact host names. It would need a rule for one-label subdomains of `itch.io`, for claim tabs only and not for background requests.
- Images come from `img.itch.zone`. PRIVACY.md would need a new row.

## Rules

- [Terms](https://itch.io/docs/legal/terms): no clause on bots or automation was found. Section 3 (acceptable use) forbids "maliciously manipulating" the interface and allows ending accounts at itch.io's discretion.
- [robots.txt](https://itch.io/robots.txt) allows `/sales`, `/s/` and `/games`. It blocks `/search`, `/checkout/`, `/game/download/` and others. [Creator subdomains](https://garagemonke.itch.io/robots.txt) block `/*/download/`, where the claim box is. That rule is for crawlers, and the claim runs in your own tab, but it's worth knowing.
- ItchClaim warns that using it may get an account suspended. No confirmed case was looked for.

## Risks and open questions

- Creators control part of their pages (text and styling). Trust the page's data, not what it looks like.
- Volume: a sale season could mean dozens of claims. Use a per-run limit, a pause between claims, and only the first page or two of the list.
- Quality and adult content: many entries are tiny, and some may be adult. A minimum normal price could help, but is only known for one-game sales without opening the game page.
- A bundle page can hold many games (one had 16). Each game is claimed on its own page.

**Effort:** S for the list, M for claiming.

## Built in 2.1.0

`src/stores/itch.js` (list) and `src/content/itch.js` (claim). Tests: `tests/itch.cjs` and the `itch…` scenarios in `tests/e2e.cjs`.
