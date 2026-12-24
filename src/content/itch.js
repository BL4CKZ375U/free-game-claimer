// itch.io: claim a game that is 100% off for a while. The way there is the creator's game
// page, its "purchase" page, that page's "No thanks, just take me to the downloads" link, and
// the claim box on the download page. Nothing on that way is a payment: the price box, the
// amounts and the payment buttons are never touched. Class names, not texts, decide: itch.io
// is translated, and creators style their own pages.
FGC.run(async (task) => {
  const { waitFor, click, sleep } = FGC;
  if (window !== window.top) return null;

  const game = new URL(task.item.url);
  const GAME = game.pathname.replace(/\/+$/, '');
  const here = location.pathname.replace(/\/+$/, '');
  const CLAIMING = `fgc-itch-claiming:${GAME}`; // this tab only

  if (/^\/(login|register)\b/.test(here)) return { status: 'notLoggedIn' };
  if (location.host !== game.host) return { status: 'error', message: 'itch.io sent the tab to another page' };

  const owned = () => !!document.querySelector('.purchase_banner .ownership_reason');

  // The prices in the page's own data, in cents: [normal price, price now].
  const prices = () => {
    for (const s of document.querySelectorAll('script:not([src])')) {
      const data = s.textContent.match(/\{[^{}]*"actual_price":\d+[^{}]*\}/)?.[0];
      const normal = data?.match(/"min_price":(\d+)/)?.[1];
      if (normal) return [Number(normal), Number(data.match(/"actual_price":(\d+)/)[1])];
    }
    return null;
  };
  const notFree = () => ({ status: 'notFree', message: 'No longer free (itch.io shows a price)' });

  /* ------------------------------------------------ after a claim: is it there? */
  if (task.mode === 'verify') {
    await waitFor(() => owned() || document.querySelector('.buy_btn'), { timeout: 20000 });
    if (owned()) return { status: 'owned' };
    return document.querySelector('.buy_btn') ? { status: 'notOwned' } : { status: 'error', message: 'Could not check' };
  }
  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };

  /* ----------------------------------------------------------- the game page */
  if (here === GAME) {
    const buyLink = () => /** @type {HTMLAnchorElement | null} */ (document.querySelector('a.buy_btn[href$="/purchase"]'));
    await waitFor(() => owned() || buyLink(), { timeout: 20000 });
    if (owned()) return { status: 'owned' };
    const p = prices();
    // "Unavailable" is final for this sale, so only a page that is surely the game's may say it.
    if (!buyLink()) return p ? { status: 'unavailable', message: 'No free offer on the game page (it may have ended)' } : { status: 'error', message: 'The game page did not load' };
    if (p && p[1] !== 0) return notFree();
    location.href = `${location.origin}${GAME}/purchase`;
    return null; // this script runs again on the next page
  }

  /* ------------------------------------------------------- the purchase page */
  if (here === `${GAME}/purchase`) {
    const form = /** @type {HTMLElement | null} */ (await waitFor(() => document.querySelector('form.buy_form'), { timeout: 20000 }));
    if (!form) return { status: 'error', message: 'The purchase page did not load' };
    let loggedIn = null;
    try {
      loggedIn = JSON.parse(form.dataset.opts).logged_in;
    } catch {}
    // Signed out, the download page would offer to create an account instead.
    if (loggedIn === false) return { status: 'notLoggedIn' };
    // Two signs, both must say zero: the page's data and the price box.
    const p = prices();
    const box = /** @type {HTMLInputElement | null} */ (form.querySelector('input[name="price"]'))?.value || '';
    if ((p && p[1] !== 0) || /[1-9]/.test(box)) return notFree();
    if (!p || !/0/.test(box)) return { status: 'error', message: 'Could not read the price' };
    const link = document.querySelector('.direct_download_btn');
    if (!link) return { status: 'unavailable', message: 'No free offer on the game page (it may have ended)' };
    FGC.log('price is 0; opening the downloads');
    click(link);
    // The next page runs this script again; still being here means nothing happened.
    await sleep(25000);
    return { status: 'error', message: 'itch.io did not open the download page' };
  }

  /* ------------------------------------------------------- the download page */
  if (here.startsWith(`${GAME}/download/`)) {
    const claimBox = () => document.querySelector('.claim_to_download_box');
    // itch.io's own "The game is now linked to your account". A page without the claim box
    // proves nothing (an error page has none either); if the notice is missed, the next try
    // finds the game already owned.
    const confirmed = async (timeout) =>
      (await waitFor(() => !claimBox() && document.querySelector('.global_flash.notice'), { timeout }))
        ? { status: 'claimed' }
        : { status: 'error', message: 'itch.io did not confirm the claim' };
    if (sessionStorage.getItem(CLAIMING)) {
      sessionStorage.removeItem(CLAIMING);
      return confirmed(8000);
    }
    await waitFor(claimBox, { timeout: 10000 });
    const form = /** @type {HTMLFormElement | null} */ (claimBox()?.querySelector('form'));
    // The creator can limit a sale to downloads, without a place in the library.
    if (!form) return { status: 'unavailable', message: 'This sale is download only: it cannot be added to a library' };
    if (document.querySelector('.user_panel_widget a[href*="/login"]')) return { status: 'notLoggedIn' };
    const button = form.querySelector('button, input[type="submit"]');
    // The claim form has one button and nothing to fill in. Anything else isn't it.
    const extra = [...form.elements].some((e) => e !== button && /** @type {HTMLInputElement} */ (e).type !== 'hidden');
    if (!button || extra || new URL(form.action).origin !== location.origin) {
      return { status: 'error', message: 'The claim box has changed' };
    }
    FGC.log('claiming');
    sessionStorage.setItem(CLAIMING, '1');
    click(button);
    // Normally a new page loads now, and this script runs again there.
    const result = await confirmed(25000);
    sessionStorage.removeItem(CLAIMING);
    return result;
  }

  // Creators can redirect or rename a page.
  return { status: 'error', message: 'itch.io sent the tab to another page' };
});
