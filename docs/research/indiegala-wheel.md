# IndieGala's daily Wheel of Fortune

Checked 2026-12-24 on public pages, signed out. Nothing was spun. **Seen** = read on the page or in IndieGala's own public script. **Reported** = someone else's description. **Inferred** = our conclusion.

## Recommendation: build as opt-in, off by default, low priority

First confirm the points under "Needs a logged-in check". The usual prize is small, so skipping it would cost users little.

## Facts

| Question | Answer | Basis |
|---|---|---|
| Does it exist? | Yes. The home page banner says "Wheel of fortune: Login and claim your reward!" | Seen [1] |
| Where? | In the account menu on www.indiegala.com ("Wheel of Fortune ready!"). It also opens by itself about a second after the page loads. The markup is on the home page and on `/showcase` | Seen [1][2] |
| Prizes | "Points, credits, coupons or other rewards" | Seen in IndieGala's blog [3] |
| Steam keys? | Sometimes, as the top prize. A won key is said to appear as a gift in the library's "G. Giveaway" tab, where it may have to be revealed first | Reported [4]; no official source found |
| How often? | Daily | Seen [3]. When the day resets is unknown: one project assumes 24 hours, another a calendar day |
| Login? | Needed. The wheel is only built when the site's user data says you're signed in | Seen [1] |
| Cost? | No payment, points or purchase step in the page or script. IndieGala's post on X says it costs nothing | Seen [1][2]; X post seen only in search results |
| Captcha? | None in the spin request. One spinner project meets a captcha, but at login, which we never automate | Seen [2]; reported [5] |

### How a spin works (seen in the site's script [2])
- The user data already contains the prize list with the winner marked **before** the spin. The animation is only for show.
- Clicking **Spin** sends one `POST /ajax/fortune-wheel-redeem` with the page's CSRF token and no body.
- The page shows "Congrats!" **even if that request fails**: the answer is only written to the console. So the panel alone doesn't prove the prize was credited.
- Afterwards the menu entry changes from a link to plain text.

## Is it gambling?

- **Chrome Web Store** [6]: bans real-money gambling, naming lotteries and games of skill with prizes "of cash or other value". Simulated gambling is allowed only without prizes of value.
- **Mozilla**: the add-on policies [7] don't mention gambling. The Acceptable Use Policy [8] bans *illegal* gambling.
- **Inferred:** a free spin with no stake isn't real-money gambling. But "credits" may mean GalaCredit, a balance in US dollars that can be spent in IndieGala's shop [9], so a prize can have value. A strict Chrome reviewer could object. Risk: low, not zero. A similar extension's release notes say it has had this since version 3.0.0 [4]; that is no promise for us.
- Mozilla also wants unexpected features to be opt-in and described. A separate switch, off by default, fits.

## IndieGala's terms [10] (dated May 25, 2020)

- Automated systems are banned when they send more requests than a person could. One spin a day doesn't.
- A broader clause bans reaching content by means "other than those provided or authorized by the Service". Clicking the site's own button in a normal tab is the safest reading, but IndieGala could disagree.
- They may suspend an account at any time, for any reason. The account also holds bought games, so the setting must say so.
- No rule about the wheel itself was found.

## Permissions and privacy

- **Hosts:** `www.indiegala.com`, already part of the IndieGala store. No new permission and no new prompt.
- **Privacy:** nothing new leaves the browser. The site's user data also holds account details; our script must not request or read it. It only needs the menu entry and the prize label.

## Design (effort: M)

**Setting:** `indiegalaWheel: false` in `src/shared/constants.js`. Shown under IndieGala as "Spin the daily Wheel of Fortune", with the note "Free, once a day. IndieGala picks the prize. Automating it may go against its terms." Switching IndieGala on must not switch this on.

**Background (`src/background.js`):**
1. After a run's IndieGala claims, continue only if the store and the setting are on, access is granted, IndieGala isn't in its login pause, automatic claiming is on (or the user clicked "Check now"), and `wheel.nextAt` has passed.
2. Call `runTask({ store: 'indiegala', mode: 'wheel', url: 'https://www.indiegala.com/showcase' }, { timeout: 90_000 })`. Don't use the home page: it has a newsletter reCAPTCHA that `detectCaptcha()` could mistake for a security check.
3. Handle the result separately from `claimItem`: a spin isn't a game, so it stays out of `claimed`, the claim count and the "rate us" card.
4. Save `wheel: { at, nextAt, status }` in local storage. Next try: 24 hours after a spin, 6 hours after "already used", 24 hours after an error. No retry loop.

**Page script (`src/content/indiegala.js`), new mode `wheel`:**
1. Wait up to 20 s for `#main-menu-user > .logged`. The page starts as "not logged" for everyone, so don't decide early. Never appears: `notLoggedIn`.
2. `.menu-fortune-wheel a` means ready, plain text means used, neither means no wheel.
3. If the wheel isn't open, click the menu link. Click `.fortune-wheel-outer button` once. Never call the endpoint directly.
4. Read the short prize label (`.fortune-wheel-results h4`). It's filled in at the click. Don't wait for the animation, which may stall in a background tab (inferred).
5. Wait 3 s, set a `sessionStorage` flag and reload once. The spin counts only if the menu now shows it as used. With the flag set, never click again.

| Result | Meaning |
|---|---|
| `claimed` + `prize` | Spun, and the menu confirms it |
| `owned` | Already used today |
| `unavailable` | No wheel on the page |
| `notLoggedIn` | Existing login handling |
| `error` | Clicked but not confirmed, or the layout changed |

`cleanResult` needs one new field, `prize` (text, 80 characters at most). The longer prize text could hold a coupon, so it's neither read nor logged.

**Prize:** log the label and, if claim notifications are on, say "IndieGala wheel: you won …" with a link to `https://www.indiegala.com/library`. Version 1 doesn't open the library or reveal keys; see [steam-keys.md](steam-keys.md).

**Docs to update when built:** PRIVACY.md, the store listing, and the reviewer notes in PUBLISHING.md.

### Mock tests to add (`tests/e2e.cjs`)
- `wheel`: ready, one POST, reload shows used; saved as spun and not in `claimed`.
- `wheeloff`: setting off (the default); no wheel tab and no POST.
- `wheelused`: plain text in the menu; no click.
- `wheelfailed`: the POST answers 500 while the page shows "Congrats!"; result `error`, exactly one POST.
- `wheelloggedout`: `notLoggedIn`, no POST.
- `wheelnone`: menu without the entry; `unavailable`.
- `wheeltwice`: two runs on one day; one POST.
- `upgrade.cjs`: old settings get `indiegalaWheel: false`.

## Checked signed in (2026-12-24)
**Built in 2.1.0.** One spin was made by hand on `/showcase`: the wheel opened by itself, the prize ("10 GalaSilver") was in the results' `h4` right after the click, and the menu entry lost its link, also after a reload. No captcha.

Still open: when the wheel becomes ready again, whether "credits" are GalaCredit, and where a Steam key prize appears.

## Sources
1. https://www.indiegala.com/ and https://www.indiegala.com/showcase
2. https://www.indiegala.com/static/js/frontend/scripts.js?v=20261222
3. https://www.indiegala.com/blog/2025/12/05/happy-birthday-indiegala-from-small-indie-dream-to-global-pc-game-store/
4. https://github.com/spin311/epic-free-games-claim (README, release notes and source, read for facts through a summary; GPL-3.0, no code copied)
5. https://github.com/maximunited/indiegala-auto-spin (README) and https://github.com/felipecrs/ssoxy/pull/118
6. https://developer.chrome.com/docs/webstore/program-policies/regulated-goods-and-services
7. https://extensionworkshop.com/documentation/publish/add-on-policies/
8. https://www.mozilla.org/en-US/about/legal/acceptable-use/
9. https://docs.indiegala.com/support/galacredit.html
10. https://www.indiegala.com/terms-of-service

Sources 3 to 9 were read through a page-summary tool, so check the wording before quoting them.
