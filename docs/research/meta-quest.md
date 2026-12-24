# Meta Quest (meta.com/experiences): can we claim its free apps?

Checked on 2026-12-24, without an account. **SEEN** means seen on a public page. **GUESS** means it needs a login or a longer look.

**Recommendation: skip it.** Offers are rare, there's no public list of them, Meta's terms forbid automated access, and the permission covers all of `www.meta.com`. Effort if built anyway: **L**, with steady upkeep. At most, mention Quest giveaways if an outside feed we already use lists them.

## Is there anything to claim?

- **SEEN** Paid apps do become free for a while, but it's up to each developer and there's no programme or schedule:
  - February 2025: Project Aeroes, free for 30 days, then $9.99 ([UploadVR](https://uploadvr.com/project-aeroes-early-access-launch)). Skader and Zen Garden (€9.99 each) and Republique were free around the same time ([mydealz](https://www.mydealz.de/magazin/meta-quest-3-spiele-kostenlos-republique-skader-und-mehr-gratis-im-horizon-store-23359)).
  - A "free to keep" The Doors deal, already ended; the page gives no date ([hotukdeals](https://www.hotukdeals.com/deals/the-doors-meta-quest-vr-free-to-keep-4890769)).
  - No current one was found on the day of the check. That isn't proof there are none.
- These are **not** giveaways we could claim:
  - Horizon+ monthly games: part of a paid subscription
  - Games that come with a new headset
  - Free trials and free weekends
- Always-free apps can be added at any time, so there's no deadline to protect the user from. Adding many of them would only fill the library.
- **Regions:** the pages exist for many countries. Which offers apply where wasn't checked.

## Where a list could come from

- **SEEN** [meta.com/experiences](https://www.meta.com/experiences/) answers a plain request, but its HTML holds **no apps and no prices**. Scripts load them afterwards from Meta's internal requests, which aren't documented. We didn't try to call those.
- **SEEN** One app page does have JSON-LD with `"price": 0`, title and image. It has **no original price and no end date**.
- So in that data an always-free app and a temporarily free one look the same. **The page as shown in a browser can tell them apart** (checked once on 2026-12-24, signed out, at the owner's request): [Sharknado VR](https://www.meta.com/en-gb/experiences/pcvr/sharknado-vr/2065958466801059/), a PC VR (Rift) app, showed **Get** next to a crossed-out $1.99. No end date was found. So one known page could be checked for a sale, but finding such pages still needs a list.
- Example of an unclear one: ["Bull hit: all FREE for limited time!"](https://www.meta.com/en-gb/experiences/bull-hit-all-free-for-limited-time/9638789212799032/) says so only in its *title*, which the developer writes. It can't be trusted as a sign of a sale.
- To know that a price dropped, we'd have to store the prices of many app pages and compare them. That is exactly the automated collection Meta forbids.

There is **no prototype**, because discovery doesn't work without a login or internal requests.

## Claiming (all GUESS)

- The user would be logged in on meta.com, open the app's page and press a **Get** or price button, perhaps followed by a confirmation.
- Being sure the price is 0: the JSON-LD price and the total in the confirmation would both have to read 0.
- Not logged in: probably a login page on another Meta host.
- Already owned: probably a different button on the app's page. It could be read in the claim tab, with no background cookies.
- **From help pages** (search results only): Meta has a Store PIN for purchases ([help](https://www.meta.com/help/quest/1277401553263332/)), and a child's account needs a parent. An older guide says a card is needed for paid apps but not for free ones ([PhoneArena](https://phonearena.com/ar-vr/how-to/how-to-buy-games-for-quest-2-request-refund-change-payment-method_id147036)). A paid app at 0 may fall on either side. A saved card plus one wrong click is a real purchase.
- Whether an account without a headset can claim is unknown.

## Permission: what access to meta.com means

- The narrowest rule we could write is `https://www.meta.com/experiences/*`. **It doesn't help.** Chrome grants access per host and ignores the path, so the user would be asked for "Read and change your data on www.meta.com", and that is what they'd give. The same happens today with `www.amazon.com/ap/`.
- `www.meta.com` isn't only the Quest store. The same host has a cart, orders, returns, login, help and legal pages (**SEEN** in its robots.txt and in links). Pages for a logged-in user can show purchases and account details (**GUESS**).
- It wouldn't give access to facebook.com, instagram.com or whatsapp.com. Many users won't know that, and "meta.com" in the prompt of a privacy-focused extension will worry them, with good reason.
- Our own code would still only run in tabs it opened. But that is a promise in our code, not a limit the browser enforces.
- Internal requests might need further hosts. Not checked.

## Rules and risk

- **SEEN** [Meta's terms](https://www.facebook.com/legal/terms) (section 3.2) forbid accessing or collecting data from its products by automated means without permission, logged in or not. Meta may suspend or permanently disable accounts for serious or repeated breaches.
- **SEEN** [robots.txt](https://www.meta.com/robots.txt) opens with a notice against automated collection without written permission. Its rules don't block `/experiences/`, but they do block carts, orders, login and search.
- The Quest-specific terms weren't read: the address tried gave a 404.
- **What's at stake:** a Meta account holds the user's bought Quest games and can be linked to Facebook and Instagram. Losing it over a free $10 app is a bad trade.

After reading those terms, no more requests were sent to meta.com. Three pages had been fetched: robots.txt, the store's front page and one app page, plus two tries at legal pages (one gave a 404, one was only an index).

## If the owner still wants it

- [ ] Get Meta's written permission, or accept the risk to users' accounts in writing in PRIVACY.md
- [ ] In a logged-in browser: which button a temporarily free paid app shows, and whether a PIN or card is asked for
- [ ] What an owned app's page looks like
- [ ] Whether an account without a headset can claim

What would change the recommendation: a public Meta page or feed of temporarily free apps with end dates, and terms that allow this use.
