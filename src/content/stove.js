// STOVE: claim a paid game that is 100% off for a while. "Buy Now" on the game's page opens
// an order window for this one game (the cart is never used), with a "Final Payment Amount"
// and a "Purchase $0.00" button (seen live, Dec 2026; see docs/research/stove.md).
// Safety: that button is only pressed while the page's own data, the final amount and the
// button itself all say zero. Pressing it also agrees to STOVE's order notes, so it's left
// to the user when they switched that option off.
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled, visible } = FGC;
  if (window !== window.top) return null;
  if (task.mode !== 'claim' && task.mode !== 'verify') return { status: 'error', message: 'Unsupported mode' };

  const id = String(task.item.id);
  const ORDERED = `fgc-stove-ordered:${id}`; // this tab only: how often the page was loaded since the order
  const gamePage = () => new RegExp(`/games/${id}/?$`).test(location.pathname);

  // Being on the page is enough: a narrow window hides the header's buttons.
  const signedOut = () => !!document.querySelector('button[class*="gnb-user-button-login"]');
  const signedIn = () => !!document.getElementById('gnb-user-menu-button-target');
  const buyNow = () => byText('button', /^buy now$/i)[0] || null;
  // The "In Library" tag above the title. Other games' cards on the page are links and can have one too.
  const owned = () =>
    !buyNow() && [...document.querySelectorAll('span')].some((s) => !s.children.length && /^in library$/i.test(text(s)) && visible(s) && !s.closest('a'));

  /** An amount like "$0.00" or "₩0": true (zero), false (not zero), null (no amount). */
  const isZero = (s) => (/\d/.test(s) ? !/[1-9]/.test(s.replace(/[^\d]/g, '')) : null);
  // The price in the page's own data (schema.org).
  const pagePrice = () => {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        for (const d of [JSON.parse(s.textContent)].flat()) if (d?.offers && 'price' in d.offers) return Number(d.offers.price);
      } catch {}
    }
    return null;
  };

  // The game page draws its header and buttons some seconds after loading.
  // Without either sign in the header, a button that has been there for a while will do.
  const settle = () => {
    let since = 0;
    return waitFor(() => {
      if (owned() || signedOut()) return true;
      if (!buyNow()) return false;
      since ||= Date.now();
      return signedIn() || Date.now() - since > 10_000;
    }, { timeout: 40_000 });
  };

  const wasOrdered = Number(sessionStorage.getItem(ORDERED)) || 0;
  if (!gamePage()) {
    // STOVE can end an order on a page of its own: the game's page tells whether it worked.
    if (!wasOrdered) return { status: 'error', message: 'STOVE sent the tab to another page' };
    location.href = task.item.url;
    return null;
  }

  if (task.mode === 'verify') {
    await settle();
    if (owned()) return { status: 'owned' };
    return !signedOut() && buyNow() ? { status: 'notOwned' } : { status: 'error', message: 'Could not check' };
  }

  if (wasOrdered) {
    await settle();
    if (owned()) {
      sessionStorage.removeItem(ORDERED);
      return { status: 'claimed' };
    }
    // The library can lag behind the order: look three times.
    if (wasOrdered < 3) {
      sessionStorage.setItem(ORDERED, String(wasOrdered + 1));
      await sleep(5000);
      location.reload();
      return null;
    }
    sessionStorage.removeItem(ORDERED);
    return { status: 'error', message: 'STOVE did not confirm the claim' };
  }

  await FGC.handleCaptcha();
  await settle();
  if (signedOut()) return { status: 'notLoggedIn' };
  await sleep(1500); // the "In Library" tag may replace the button a moment later
  if (owned()) return { status: 'owned' };
  const buy = buyNow();
  if (!buy) return { status: 'error', message: 'No "Buy Now" button on the game page' };
  const price = pagePrice();
  if (price === null) return { status: 'error', message: 'Could not read the price' };
  if (price !== 0) return { status: 'notFree', message: 'No longer free (STOVE shows a price)' };

  /* ------------------------------------------------------- the order window */
  const PURCHASE = /^purchase\b.*\d/i;
  /** The order window: the smallest block with both the final amount and the purchase button. */
  const order = () => {
    const button = byText('button', PURCHASE).find((b) => !/product\(s\)/i.test(text(b)));
    for (let node = button?.parentElement; node && node !== document.body; node = node.parentElement) {
      const label = [...node.querySelectorAll('dt')].find((e) => /^final payment amount$/i.test(text(e)));
      if (label) return { node, button, total: text(label.parentElement?.querySelector('dd')) };
    }
    return null;
  };
  // What STOVE says when it refuses an order. Words that were on the page before don't count.
  const REGION = /not available in your (registered )?region/i;
  const AGE = /user verification required|do not meet the age requirement/i;
  const before = text(document.body);
  const refusal = () => {
    const said = text(document.body);
    if (REGION.test(said) && !REGION.test(before)) return { status: 'unavailable', message: 'Not available in your region' };
    if (AGE.test(said) && !AGE.test(before)) return { status: 'needsAttention', message: 'STOVE asks for an identity or age check' };
    return null;
  };

  FGC.log('opening the order');
  click(buy);
  await waitFor(() => order() || refusal() || signedOut(), { timeout: 25_000 });
  if (signedOut()) return { status: 'notLoggedIn' };
  const refused = refusal();
  if (refused) return refused;
  if (!order()) return { status: 'error', message: 'The order window did not open' };
  await sleep(1500); // the amounts are filled in after the window opens

  /** Null when this order costs nothing and is for this game; otherwise the reason to stop. */
  const problem = () => {
    const o = order();
    if (!o) return { status: 'error', message: 'The order window did not open' };
    const [total, onButton] = [isZero(o.total), isZero(text(o.button))];
    if (total === false || onButton === false) return { status: 'notFree', message: 'No longer free (STOVE shows a price)' };
    if (total === null || onButton === null) return { status: 'error', message: 'Could not read the price' };
    // The amounts are in the window's right half, the game in its left one: go up to the whole window.
    let whole = o.node;
    while (whole && whole !== document.body && !/order\/payment/i.test(text(whole))) whole = whole.parentElement;
    if (!whole || whole === document.body) return { status: 'error', message: 'The order window has changed' };
    // Something in it must be exactly this game's name (the search's, or the page's own title).
    const plain = (v) => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const names = [task.item.title, document.title.match(/^(.+?)( Discount \| .*)? \| STOVE$/)?.[1]].map(plain).filter(Boolean);
    if (![...whole.querySelectorAll('*')].some((e) => names.includes(plain(text(e))))) {
      return { status: 'error', message: 'The order is for something else' };
    }
    return null;
  };
  const stop = problem();
  if (stop) return stop;

  // Boxes still to be ticked in the window. None were there live; STOVE's texts have some for a
  // first order. Only an agreement to the notes or terms is ticked; one about personal data,
  // other companies or advertising is always left to the user.
  const isBox = (c) => !c.checked && !isDisabled(c) && c.id !== 'buy-now-max-discount';
  const boxes = () => [...order().node.querySelectorAll('input[type="checkbox"]')].filter(isBox);
  const words = (c) => text(c.labels?.[0] || c.parentElement);
  const plainTerms = (c) => /\b(agree|terms|notes)\b/i.test(words(c)) && !/personal|privacy|third|market|advert|news|promo|optional/i.test(words(c));

  let byUser = task.data?.acceptTerms !== true;
  if (!byUser) {
    for (const c of boxes().filter(plainTerms)) {
      click(c);
      await sleep(400);
    }
    byUser = boxes().some((c) => !/optional/i.test(words(c))) || isDisabled(order().button);
  }
  if (byUser) {
    FGC.log('STOVE asks you to agree to its order notes');
    FGC.attention('stoveTerms');
    // Set first: STOVE may load another page as soon as the user has pressed the button.
    sessionStorage.setItem(ORDERED, '1');
    const answered = await waitFor(() => !order() || owned(), { timeout: 10 * 60_000, interval: 1000 });
    if (!answered) {
      sessionStorage.removeItem(ORDERED);
      return { status: 'needsAttention', message: "STOVE's order was not confirmed" };
    }
    FGC.attentionDone();
  } else {
    // Read once more, right before the click.
    const last = problem();
    if (last) return last;
    FGC.log('confirming the free order');
    sessionStorage.setItem(ORDERED, '1');
    click(order().button);
    await waitFor(() => !order() || owned() || refusal(), { timeout: 25_000 });
    const no = !owned() && refusal();
    if (no) {
      sessionStorage.removeItem(ORDERED);
      return no;
    }
  }
  await sleep(3000);
  await FGC.handleCaptcha();
  // Only the freshly loaded game page proves it: this script runs again there.
  location.href = task.item.url;
  return null;
});
