# Release testing

Automated tests cover everything that works without an account:
- mocked claim flows for every store
- security attack tests
- live discovery against the real stores
- live signed-out runs of every store script, in Chrome and Firefox

What they **can't** cover is claiming with a real logged-in account. Run this checklist once per release candidate, in a normal browser profile where you're logged in to the stores.

Takes about 20 minutes. Nothing here can spend money: an Epic checkout that isn't free is refused, and Steam only uses free-license forms.

## Setup
1. `npm run build`.
2. Load the build:
   - **Chrome:** load `dist/chrome` unpacked.
   - **Firefox:** load `dist/firefox/manifest.json` as a temporary add-on, then in `about:addons` → Free Game Claimer → Permissions, allow the store sites.
3. Open the popup → **Settings**:
   - Turn on the stores you have accounts for, then click **Allow all** once and accept the browser's prompt.
   - Turn on **Only list games** for the first pass.

## 1. Discovery (list only)
- [ ] Click **Check now**. The status line shows progress and ends with "Last check just now".
- [ ] **Free Games** lists the current Epic weekly game(s), plus anything free on the other enabled stores.
- [ ] Games you already own show **In library**, not **Waiting**.
- [ ] No store shows a "Log in" banner even though you're logged in. (If one does, that store's login detection is broken.)

## 2. Claims
Turn **Only list games** off, then for each store click **Claim now** on one game:

| Store | Expected | Pass |
|---|---|---|
| Epic | A background tab opens, the game is added (check your Epic library), the popup shows **Claimed** | [ ] |
| Epic, already owned | **In library**, no checkout | [ ] |
| Steam (when a free-to-keep game exists) | Added to your Steam library | [ ] |
| GOG (when a giveaway runs) | Added. If the GOG email opt-out is on, check GOG settings → subscriptions | [ ] |
| IndieGala | Freebie appears in your IndieGala library | [ ] |
| Prime Gaming | Amazon Games game: shows **Collected** on Luna. GOG/Microsoft/Legacy game: a code appears under **Codes to redeem** | [ ] |
| Fab (experimental; sign in on fab.com first) | Asset appears in your Fab library | [ ] |

- [ ] Tabs close by themselves after each claim (except Prime account-linking, which stays open on purpose).
- [ ] A notification appears for claimed games.

## 3. Edge cases
- [ ] **Logged out:** log out of one store and click **Check now**. You should get a "Log in" banner and notification within about a minute, with no endless tab.
- [ ] **Captcha:** if Epic shows a security check, the tab comes to the front with a ⚠ title. Solve it and the claim finishes.
- [ ] **Schedule:** set "Once a day at…" to the next hour and leave the browser open. The check runs on time.
- [ ] **Restart:** restart the browser with "Also check when the browser starts" on. A check runs about a minute later.

## 4. Report
Open **Claimed → Activity log → Copy diagnostics** and paste it into the release issue together with the ticked checklist. The report has no cookies, account details or codes.
