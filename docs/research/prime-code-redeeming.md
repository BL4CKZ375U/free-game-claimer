# Redeeming Prime Gaming codes on Microsoft and Legacy Games

Checked 2026-12-24 on public pages, signed out. No code was entered and no form was sent. **Seen** = read on the page. **Reported** = someone else's description. **Inferred** = our conclusion.

## Recommendation

- **Microsoft: skip.** Keep Copy and Open.
- **Legacy Games: skip for now.** Keep Copy and Open. It's technically easy, but would make the extension store and send an email address.

| | GOG (today) | Microsoft | Legacy Games |
|---|---|---|---|
| Login | GOG | Microsoft account | None |
| Personal data typed | None | None seen | Email address, twice |
| New site access | None (GOG store) | At least 2 sites | 1 or 2 sites |
| What the account holds | Games | Often email, files, payment methods, Windows sign-in | No account needed |
| Automation effort | Done | L | M |

## Microsoft

**Pages**
- Microsoft's help says to go to `redeem.microsoft.com`, sign in and enter the code [1].
- Signed out, both `redeem.microsoft.com` and `account.microsoft.com/billing/redeem` redirect to Microsoft's sign-in page (seen). Nothing past it was seen.
- Another extension's source says the form is in a frame from `www.microsoft.com` inside the `account.microsoft.com` page, with a code field and more than one possible button (Next, Redeem, Confirm…) [2]. Reported, not checked.
- Captcha: unknown. No source mentions one.

**Errors** (reported in Microsoft's forums, seen only in search results): the code belongs to another region than the account; "TooManyRequests" on product keys, in one case still there after 24 hours.

**Permissions:** `account.microsoft.com` and `www.microsoft.com`, plus probably `login.live.com` to notice a sign-in page. The prompt would say roughly "Read and change your data on account.microsoft.com and www.microsoft.com" (inferred; the browser writes it). Access to a site covers all of it, not just the redeem page. `account.microsoft.com` is where people manage their Microsoft account.

**Is that justified? No.** It would save one paste and a few clicks per code, for wide access to one of a person's most sensitive accounts. It would also weaken our promise of minimal permissions.

**Terms:** the Microsoft Services Agreement (effective September 30, 2026) [3] has no clause found that bans automating a redeem. It bans getting around access restrictions and "automating inauthentic activity". Microsoft can close an account that breaks its rules, and content licences and balances can be lost with it. Only part of the agreement was read, through a summary.

**Risk:** unlikely, but very costly. Other kinds of Microsoft codes add subscriptions or money, so a script pressing "Confirm" can't be sure what it agrees to.

## Legacy Games

**Page:** each game has its own page, for example `promo.legacygames.com/time-travel-escape-room-game-luna/` (seen). There's no general one: hidden fields tie the form to a promotion. The right link comes from the Amazon offer page, and `src/content/prime.js` already saves it.

**Form** (seen [4]):
- Code, email address and email address again, all required.
- A newsletter box that is **ticked in advance**.
- A Submit button. No login, and no captcha in the page's HTML. One could still appear after sending.

**After sending** (Legacy's help page [5]): download the Legacy Games Launcher and sign in with that email address. No account is created. Games stay with the address used; a wrong one has to be fixed by support.

**Reported** [6]: codes look like XXXXX-XXXXX-XXXXX, success leads to a thank-you page on `legacygames.com`, and a used code is accepted again for the same address.

**Permissions:** `promo.legacygames.com`, plus `legacygames.com` to see the thank-you page. Prompt, roughly: "Read and change your data on legacygames.com and promo.legacygames.com" (inferred).

**Privacy:** today the extension stores no personal details that the user types. This would add an email address to its storage and send it to Legacy. The promotion page also loads Google Analytics and Tag Manager (seen), as it does when opened by hand.

**Terms:** Legacy's privacy policy (October 1, 2025) [7] has nothing about automation. Its terms of use weren't read. `robots.txt` blocks nothing. Account risk is low.

**Why skip:** the gain is small, a typo sends games to the wrong address, and "we never handle your personal details" is worth more. Browsers already fill in email addresses.

## Small improvements instead (effort: S)

No new permission, setting, message or status is needed.
1. **`src/shared/constants.js`:** the last-resort Legacy link opens the shop's home page, which isn't a redeem page. It's rarely reached, because without a promo link `prime.js` saves the Amazon offer page. Use `https://legacygames.com/help/` and add `legacygames.com` to `REDEEM_HOSTS`. This list only decides which links may open; it grants no access.
2. **`src/popup/popup.js`:** a note on the code row. Legacy: "Asks for your email address. Untick the newsletter if you don't want it." Microsoft: "Check that you're signed in to the right Microsoft account."
3. Keep **Done** as the user's own confirmation.

### Mock tests to add
- `e2e.cjs`, Legacy offer with a promo link: the saved code keeps that exact link.
- `e2e.cjs`, Legacy offer without one: the saved link is a page where the user can act.
- `popup.cjs`: Microsoft and Legacy codes show Copy, Open and Done, no Redeem, and the right note.
- `security.cjs`: `safeRedeemUrl` refuses lookalikes such as `promo.legacygames.com.example.com`.
- `manifest-guard.cjs` already fails if a Microsoft or Legacy site is added to the permissions.

## If users ask for Legacy later

Opt-in, off by default, with its own permission request. The user types the address in Settings. Untick the newsletter box every time. Send once, never retry by itself, and mark the code redeemed only on the thank-you page. PRIVACY.md would have to change first, and Firefox's data-collection declaration should be reviewed.

## Needs a logged-in check
- On an Amazon Prime account: that a Legacy offer still shows its `promo.legacygames.com` link, and what a Microsoft code looks like.
- Nothing on Microsoft, as long as it's skipped.

## Sources
1. https://support.microsoft.com/en-us/help/10604
2. https://github.com/spin311/epic-free-games-claim (source read for facts through a summary; GPL-3.0, no code copied)
3. https://www.microsoft.com/en-us/servicesagreement
4. https://promo.legacygames.com/time-travel-escape-room-game-luna/
5. https://legacygames.com/help/
6. https://github.com/spin311/epic-free-games-claim/pull/28
7. https://legacygames.com/privacy-policy/

Sources 1 to 3 and 5 to 7 were read through a page-summary tool, so check the wording before quoting them.
