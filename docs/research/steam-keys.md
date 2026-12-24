# Activating Steam keys

Checked 2026-12-24 on public pages, signed out. No key was entered. **Seen** = read on the page or in Steam's own public script. **Reported** = someone else's description. **Inferred** = our conclusion.

## Recommendation: skip automatic activation

If the extension ever holds Steam keys, show them with today's **Copy** and **Open** buttons and let the user activate them. Reasons:
- Steam's agreement now bans scripts from interacting with Steam "in any manner".
- Activation is permanent, and each one needs the user's agreement.
- Failed tries can lock activation for a while.
- By hand it takes a few clicks, for a prize that is rare.

## Facts

**Page:** `https://store.steampowered.com/account/registerkey`. Signed out, it redirects to Steam's login (seen). A `?key=` part survives that redirect (seen); that the page then fills it in is widely known but wasn't checked.

**Steps** (seen in the page's script [1]):
1. Enter the key.
2. Tick the Steam Subscriber Agreement box. Without it the page refuses. The box is cleared again whenever the form is shown.
3. Click the button. The page sends the key and session id to `/account/ajaxregisterkey/`.
4. On success it lists the products added.

There's no captcha step in that script. Whether Steam ever adds one is unknown.

**Answers** (seen [1], paraphrased):

| Code | Meaning | Key used up? |
|---|---|---|
| success = 1 | Activated; product names are listed | Yes |
| 9 | This account already owns it | Not stated. Probably not (inferred) |
| 13 | Not available in this country | No, Steam says so |
| 14 | Not a valid key | No |
| 15 | Already activated by a different account | Yes, by someone else |
| 24 | Needs another product (the base game) first | Not stated. Probably not (inferred) |
| 36 | Must be played on PlayStation 3 first | Not stated |
| 53 | Too many recent tries from this account **or internet address** | No |
| 4 / other | Unexpected error: not redeemed, wait 30 minutes | No, Steam says so |

**Lockout:** Steam only says to try later. ArchiSteamFarm waits a full hour [2]. Community posts give limits from about 6 failures to 30 activations; none is official. Because the address counts too, one person's failures could affect others on the same network (inferred).

**Can't be undone:** the agreement says that even if access to a game is ended, its key can't be registered to another account [3].

## Terms

Steam Subscriber Agreement, last updated **September 10, 2026** [3], seen:
- **Section 4.C:** no "scripts, bots, macros, or other non-human-controlled systems" to interact with Steam's content and services "in any manner".
- **Section 4.D:** Valve may detect this automatically, and may restrict or end an account without notice.
- Hiding where you live to get around regional limits can also end access.

**This wording also seems to cover our existing Steam claims** (inferred). It isn't specific to keys. The README already warns that automated claiming may break a store's terms. The owner should decide whether that warning needs to be clearer for Steam.

## Permissions and privacy

- **Hosts:** `store.steampowered.com`, already granted at install. No new prompt.
- **Privacy:** little change. A key is like cash until it's used, so it must stay out of the log, notifications and diagnostics.
- **Account risk:** the highest of the three features. A Steam account often holds years of purchases.

## What stays the user's decision
- Whether to activate the key at all, rather than give it away.
- Which Steam account gets it.
- Accepting the Subscriber Agreement, each time.
- Trying again after a refusal.

## Design for the manual version (effort: S)

Not needed until something gives the extension a Steam key. The wheel design doesn't, in its first version.

- **`src/shared/constants.js`:** add `steam: 'https://store.steampowered.com/account/registerkey'` to `REDEEM_URLS`. Don't add Steam to `PRIME_DESTINATIONS`, which drives the Prime settings.
- **`src/background.js`:** save with `addCode({ destination: 'steam', destinationName: 'Steam', url: REDEEM_URLS.steam, … })`. No task tab and no page script.
- **`src/popup/popup.js`:** the existing row works: **Copy**, **Open**, **Done**. Add the note "Activating is permanent".
- **Never put the key in the link:** it would end up in the browser history.
- **Statuses and settings:** none.

### Mock tests to add
- `popup.cjs`: a Steam code shows Copy, Open and Done, and no Redeem button.
- `popup.cjs`: Open goes to the exact address above, without the key.
- `security.cjs`: a page script can't start `fgc:redeemCode` for a Steam code, and no Steam tab opens for one.
- Diagnostics don't contain the key.

## If the owner wants automation anyway

Minimum conditions: off by default; a separate setting that names the Subscriber Agreement; one key per click; no automatic retry; stop all activations for at least an hour after code 53; always keep the key. This isn't recommended.

## Needs a logged-in check
- That the page looks as its script suggests.
- That **Open** lands on the key page after signing in.

No key needs to be used for either.

## Sources
1. https://store.steampowered.com/public/javascript/registerkey.js and the redirect from https://store.steampowered.com/account/registerkey
2. https://github.com/JustArchiNET/ArchiSteamFarm/wiki/Background-games-redeemer (through a page-summary tool)
3. https://store.steampowered.com/subscriber_agreement/

Blocked (403), not read: Fanatical's help page on "Too Many Activation Attempts" and a SteamGifts thread on the limits. The community numbers come from search results only: low confidence.
