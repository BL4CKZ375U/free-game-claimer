# STOVE (store.onstove.com): can we claim its free games?

Checked on 2026-12-24, without an account. Every point is marked **SEEN** (on a public page or in a public answer), **CODE** (read in the store's own public page scripts and texts, not seen happening) or **GUESS** (needs a login to confirm).

**Recommendation: build it, in two steps.** List the games first; done. **Listing was built in 2.1.0** (`src/stores/stove.js`). Add claiming once someone with an account has walked through the checklist below. Effort: **S** for listing, **M** for claiming.

## Claiming, seen live (2026-12-25, signed in)

**This replaces the guesses about claiming further down.** Claiming was built from it in 2.1.0 (`src/content/stove.js`). Confirmed the same day with the extension itself: 4 of 4 games ordered at $0, each about 30 s, and "In Library" after reloading the page. No captcha and no further question.

- **Buy Now** on a 100%-off game's page opens a window on that same page: "Order/Payment", the one game, "Final Payment Amount $0.00" and a **Purchase $0.00** button. No cart, no `pay.onstove.com`, no payment method, no captcha.
- **No box to tick.** Above the button it says "I have reviewed and agree to the notes and order details": pressing the button is the agreement, on every order. The notes are about refunds, in-game purchases and who sells the game; nothing about passing on personal data. This account had ordered on STOVE before, so a first order may show more.
- The only checkbox is "Apply max discount" (`#buy-now-max-discount`), switched off.
- Owned: an "In Library" tag above the title and a **Play** button instead of Buy Now. Signed out: a "Log In" button in the header.
- STOVE's bot check (Akamai) answers a headless browser with a web page instead of the list. A normal Chrome gets the list.

What the extension does: it presses the button only if the page's data, the final amount and the button all say 0 and the window names this game; then it reloads the page and looks for "In Library". If boxes do appear, it ticks one about terms or notes; one about personal data, other companies or advertising is left to the user.

## Terms on automation (read in a browser, 2026-12-24)

- The operation policy (8.1.4) bans programs that disable technical protection or disrupt the normal operation of the service. It names no bots or scripts.
- The terms of use ban using the services "abnormally", without defining it.
- So there's no outright ban on automation, but the wording leaves room for one.

Signed in, a 100%-off game's page shows the old price struck through, "100% $0.00", and the ordinary **Buy Now** and **Cart** buttons. The page needed about 10 s to draw them. Nothing was clicked, so the checkout is still unconfirmed.

## Is there anything to claim?

- **SEEN** 11 paid base games cost 0 on the day of the check. Six have a real end date, from 2026-12-30 to 2027-01-18. Five have an end date in 2099 or 2999, so they are free for good.
- **SEEN** The six are mostly small indie games: original prices from $0.99 to $15.99. The $15.99 one is rated 19+.
- **SEEN** Bigger ones happen now and then:
  - Abandon Ship (about €21.70), until 21 August 2025 ([Notebookcheck](https://www.notebookcheck.net/Abandon-Ship-free-on-STOVE-for-a-limited-time.1091966.0.html))
  - SNK 40th Anniversary Collection ($29.99), until 31 December 2025 ([Notebookcheck](https://www.notebookcheck.net/From-29-99-to-0-Retro-arcade-game-bundle-with-24-SNK-classics-is-now-free-to-claim-until-Dec-31.1192027.0.html)). It cost $29.99 again on the day of the check.
- **How often:** not measured. The start dates of the six current offers (1, 17, 17, 17, 22 and 24 December 2026) suggest several a month, but December is a sale month. Running the prototype daily for a few weeks would answer this.
- Coupon deals ("any game under $10 is free") also exist ([DesiDime](https://www.desidime.com/deals/stove-store-free-games-any-game-under-10-is-free), from a search result only). They need coupons and a cart. Leave them out.
- Playing needs STOVE's own Windows client. Claiming doesn't, according to the Notebookcheck article.

### Regions

- **SEEN** The store has 13 languages and prices in several currencies. Asking as US/USD and as KR/KRW gave the same 11 games.
- **CODE** A product can still be refused: "This product is not available in your registered region." That is the country of the *account*, so it can't be known before claiming.
- **SEEN** The store works out the visitor's country from the connection and writes it into its own pages.
- STOVE has a separate Vietnamese site (onstove.vn). Not looked at.

## Where the list comes from

**SEEN** The store's search page uses a public JSON search. It answers without cookies or an account:

```
GET https://api.onstove.com/store/v2.0/products/search
    ?currency_code=USD&page=1&size=48&direction=DISCOUNT
    &types=GAME&on_discount=true&price.min=0&price.max=0
X-Lang: en
X-Nation: US
```

- Both headers are required. Without either one it answers HTTP 200 with `{"code":97999,"message":"INTERNAL SERVER ERROR"}`. So a 200 isn't enough: check `code === 0`.
- It isn't a documented API and may change without notice.

| We need | Field |
|---|---|
| Id and link | `product_no` → `https://store.onstove.com/en/games/<product_no>` |
| Title, text | `product_name`, `short_piece` (some titles are Korean even in English) |
| Image | `title_image_rectangle`, `title_image_square` (on `d2x8kymwjom7h7.cloudfront.net`) |
| Price | `amount.original_price`, `amount.sales_price`, `amount.discount_rate`, `amount.currency` |
| Dates | `amount.discount_period.start` / `.end`, in ms |
| Limited copies | `amount.discount_sales_limit_count` (0 = no limit; one current game has 5000) |
| Availability | `release_status`, `sale_status`, `restrict_status`, `disable_status` |
| Age rating | `ratings[].rating` (19 = adults only, Korean rating) |

### Telling the kinds of "free" apart (SEEN)

| Kind | How it looks |
|---|---|
| Limited-time giveaway | `paid: true`, original price above 0, sale price 0, rate 100, end date soon |
| Free for good | the same, but the end date is in 2099 or 2999 |
| Always free (423 games) | `paid: false`, original price 0 |
| Demo (1,674) | `demo: true` |
| DLC | `product_detail_type: "DLC"` |
| Bundle | `product_type: "COLLECTION"`. One shows price 0 **and** original price 0 with a 20% discount, so "price is 0" alone is not safe |

`src/stores/stove.js` keeps only the first kind. It treats an end date more than a year away as "for good".

## Claiming

Nothing here was tried. An account is needed from the first step.

1. **SEEN** The game page's HTML has the price as JSON-LD: `"offers":{"price":0,"priceCurrency":"USD",…}`. The buy buttons are not in the HTML; scripts add them later.
2. **SEEN in an article** For Abandon Ship: add it to the cart at price 0, then finish the order.
3. **CODE** An always-free game has an **Add to Library** button. A paid game at 100% off is still a `paid` product, so it goes through **Cart** → `/en/cart` → **Purchase 1 product(s)** → `/en/cart/payment` ("Check transaction amount").
4. **CODE** An order of 0 is sent to a separate request, `…/indie/item/purchase/free`, and ends on `/en/orders/<number>`. The server has an error for misuse: "This product is not eligible for 0 won purchase."
5. The page's requests go to `api.onstove.com`, another host than the page. Our `FGC.pageFetch` refuses that on purpose, so the script has to **click the page's buttons**, not send requests.

### The consent problem

**CODE** The payment page has terms to accept, even though the amount is 0. Its texts include STOVE Pay's terms, consent to collect personal data and consent to **pass personal data to a third party**, some marked "(One-time only)". The page's older version also records that agreement after a free order.

The extension should never tick these for the user. Suggested behaviour: if a consent box is not already accepted, stop with "needs you" and leave the tab open. Whether the boxes come back on every order decides if claiming can be automatic at all. **This is the biggest open question.**

### Being sure the price is 0

All of these, or stop:
- The search result passes the checks above, and is less than one run old.
- The game page's JSON-LD price is exactly `0`.
- The cart has **only this game**. The user's own cart items must never be ordered, so if the cart isn't empty at the start, stop and say so.
- The final amount on the payment page reads 0 or "Free" right before the last click, and no payment method is being asked for.

### Other states

| State | Sign | Certainty |
|---|---|---|
| Already owned | "This item is already in your library." Codes 11201, 97203. **Play** / **Download** instead of a cart button | CODE |
| Not logged in | "Login required. Would you like to log in?" Login is on `accounts.onstove.com` | CODE |
| Identity or age check | "User verification required. Proceed with verification?"; "You do not meet the age requirement…"; a page asking for the date of birth. Korean accounts have their own identity check | CODE |
| Region | "This product is not available in your registered region." Code 11217 | CODE |
| Price changed | "The price of this product has changed." Code 50005 | CODE |
| Needs a payment method | Not found for orders of 0. The normal payment window is on `pay.onstove.com` | GUESS |
| Captcha | None seen while browsing. Unknown at login or checkout | GUESS |

Texts are translated. Opening `/en/` pages should keep them English (**SEEN** for public pages, **GUESS** when logged in).

## Checking the library afterwards

- **CODE** The store asks `api.onstove.com/ownership/v1/my_purchase/list` with the user's login. Doing that from the background would be a new use of cookies or of a login token. **Don't.**
- Instead, reload the game's page in the claim tab and look for the "already in your library" state. No new permission needed. The look of that state is a **GUESS** until seen.

## Permissions

| Host | For |
|---|---|
| `https://store.onstove.com/*` | the claim tab |
| `https://api.onstove.com/*` | the list, without cookies |

- Optional, asked for when the store is switched on. Chrome should ask for "Read and change your data on api.onstove.com and store.onstove.com" (standard wording, not tested).
- `api.onstove.com` also carries account requests. We'd use one address on it, with cookies left out.
- Not needed: `accounts.`, `pay.`, `member.onstove.com`. If checkout turns out to use a frame from `pay.onstove.com`, stop there instead of adding it.
- Cover images need `https://d2x8kymwjom7h7.cloudfront.net` in the CSP's `img-src`: that exact host, not `*.cloudfront.net`, which anyone can rent.

## Rules and risk

- **SEEN** [robots.txt](https://store.onstove.com/robots.txt) allows everything. `api.onstove.com` has none (it answers with an error).
- **Not read:** the [terms of service](https://clause.onstove.com/stove/service) and [operating policy](https://clause.onstove.com/stove/oppolicy) are drawn by scripts, and a plain request gets an empty page. Whether they forbid automation is **unknown**. Read them before shipping claiming.
- **CODE** STOVE can restrict accounts "according to the operational policy". The same account may hold Smilegate's online games (Epic Seven, Lost Ark in some regions), so a ban could cost more than the free games.

## What needs a logged-in browser

- [ ] Which button a 100%-off game shows, and each page until the order is done
- [ ] Whether the consent boxes appear on every order or only the first
- [ ] The exact text of the final amount, and whether a payment method is asked for
- [ ] What the page shows once the game is owned
- [ ] Whether a birth date, phone number or identity check is required first
- [ ] Whether a captcha appears
- [ ] What the two terms pages say about automated programs

## Other open questions

- Which country to send in `X-Nation`. A fixed `US` lists the games, but says nothing about the user's region. Don't guess the user's country and send it without saying so in PRIVACY.md.
- Whether to hide 19+ games by default.
- Whether to offer the "free for good" ones as an option.
