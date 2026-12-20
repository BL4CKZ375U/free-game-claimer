// Prime Gaming, now on Amazon Luna (luna.amazon.com/claims, or a regional Luna site).
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled } = FGC;
  if (window !== window.top) return null;

  if (location.hostname.startsWith('www.amazon.')) {
    return /\/ap\/(signin|mfa|cvf)/.test(location.pathname) ? { status: 'notLoggedIn' } : null;
  }

  // "Collected" as Luna writes it in each of its languages.
  const COLLECTED = new Set([
    'collected', 'eingesammelt', 'obtenido', 'récupéré', 'raccolto', 'geclaimd', 'zebrane', 'coletado',
    'recolhido', 'hämtat', 'toplandı', 'تم الحصول عليها', '入手済み',
  ]);
  const DESTINATIONS = [['-epic', 'epic'], ['-gog', 'gog'], ['-microsoft', 'microsoft'], ['-aga', 'aga'], ['-legacy', 'legacy']];
  const destinationOf = (href) => {
    const slug = (href || '').split('/claims/')[1]?.split('/dp/')[0]?.split('?')[0] || '';
    return DESTINATIONS.find(([suffix]) => slug.endsWith(suffix))?.[1] || null;
  };
  const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // Login: the user menu renders only when signed in, "Sign in" only when signed out.
  const loginState = () => {
    if (document.querySelector('[data-a-target="user-dropdown-first-name-text"]')) return true;
    if (document.querySelector('[data-a-target="sign-in-button"]')) return false;
    if ([...document.querySelectorAll('button')].some((b) => text(b).toLowerCase() === 'sign in')) return false;
    return null;
  };
  const hasPrime = () =>
    !document.querySelector('[data-a-target="try-prime-button"]') &&
    ![...document.querySelectorAll('button')].some((b) => text(b).toLowerCase() === 'try prime');

  const signedIn = await waitFor(() => (loginState() === null ? null : String(loginState())), { timeout: 30000 });
  if (signedIn === 'false') return { status: 'notLoggedIn' };
  await sleep(800);
  if (!hasPrime()) return { status: 'noPrime' };

  const isDetailsPage = /\/claims\/[^/]+\/dp\//.test(location.pathname);

  /* --------------------------------------------- claims page: offer list */
  async function offerList() {
    const gamesTab = await waitFor(() => document.querySelector('button[data-type="Game"]'), { timeout: 15000 });
    if (gamesTab) click(gamesTab);
    const list = await waitFor(() => document.querySelector('div[data-a-target="offer-list-FGWP_FULL"]'), { timeout: 20000 });
    if (!list) return null;
    await waitFor(() => list.querySelector('.item-card__action'), { timeout: 15000 });
    for (let i = 0; i < 6; i++) {
      window.scrollBy(0, window.innerHeight * 1.5);
      await sleep(500);
    }
    window.scrollTo(0, 0);
    return list;
  }
  const cardTitle = (card) => text(card.querySelector('.item-card-details__body__primary'));
  const isCollected = (card) => [...card.querySelectorAll('p')].some((p) => COLLECTED.has(text(p).toLowerCase()));

  if (task.mode === 'scan') {
    const list = await offerList();
    if (!list) return { status: 'error', message: 'The offer list did not load' };
    const items = [];
    for (const card of list.querySelectorAll('.item-card__action')) {
      const title = cardTitle(card);
      if (!title) continue;
      const internal = card.querySelector('button[data-a-target="FGWPOffer"]');
      const href = card.querySelector('a')?.getAttribute('href') || '';
      const img = card.querySelector('img.tw-image, img');
      const src = img?.getAttribute('src') || img?.getAttribute('data-src') || '';
      const destination = internal ? 'aga' : destinationOf(href);
      if (!internal && !destination) continue;
      items.push({
        id: `${destination}:${slugify(title)}`,
        title,
        url: internal ? location.origin + '/claims/home' : new URL(href, location.href).href,
        image: src ? new URL(src, location.href).href : '',
        mode: internal ? 'internal' : 'external',
        destination,
        claimed: isCollected(card),
      });
    }
    return { status: 'ok', items };
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };
  const item = task.item || {};

  /* ---------------------------------------- in-place (Amazon Games) claim */
  if (!isDetailsPage) {
    const list = await offerList();
    if (!list) return { status: 'error', message: 'The offer list did not load' };
    const card = [...list.querySelectorAll('.item-card__action')].find(
      (c) => cardTitle(c).toLowerCase() === (item.title || '').toLowerCase() && c.querySelector('button[data-a-target="FGWPOffer"]')
    );
    if (!card) return { status: 'unavailable', message: 'Offer not listed any more' };
    if (isCollected(card)) return { status: 'owned' };
    click(card.querySelector('button[data-a-target="FGWPOffer"]'));
    const ok = await waitFor(() => isCollected(card), { timeout: 15000, interval: 400 });
    return ok ? { status: 'claimed' } : { status: 'error', message: 'Luna did not mark the offer as collected' };
  }

  /* --------------------------- store-linked offer: "Get game" on its page */
  const title = text(document.querySelector('h1')) || item.title;
  const getButton = () =>
    document.querySelector('button[data-a-target="buy-box_call-to-action"]') ||
    byText('button', /^(get game|claim game|get code|claim)$/i)[0] ||
    null;
  const btn = await waitFor(getButton, { timeout: 15000, interval: 300 });
  if (!btn) return { status: 'error', message: 'No "Get game" button' };
  if (isDisabled(btn)) return { status: 'owned' };

  const startPath = location.pathname.replace(/\/$/, '');
  click(btn);
  let outcome = null;
  await waitFor(
    () => {
      const path = location.pathname.replace(/\/$/, '');
      if (path !== startPath) {
        outcome = path === `${startPath}/details` ? 'claimed' : 'linkRequired';
        return true;
      }
      if (!getButton()) {
        outcome = 'claimed';
        return true;
      }
      return false;
    },
    { timeout: 20000, interval: 300 }
  );
  if (!outcome) return { status: 'error', message: 'Luna did not respond to "Get game"' };
  if (outcome === 'linkRequired') {
    return {
      status: 'linkRequired',
      keepOpen: true,
      message: 'Amazon asks you to link your store account. Finish it in the opened tab.',
    };
  }

  const dest = item.destination;
  if (dest === 'epic' || dest === 'aga') return { status: 'claimed', title };

  // GOG, Microsoft and Legacy Games get a code shown on the success page.
  const CODE = /\b[A-Z0-9]{5}(?:-[A-Z0-9]{5}){2,4}|\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*[0-9])[A-Z0-9]{12,24}\b/;
  const code = await waitFor(
    () => {
      for (const input of document.querySelectorAll('input:not([type="hidden"])')) {
        const m = (input.value || '').match(CODE);
        if (m) return m[0];
      }
      return text(document.body).match(CODE)?.[0] || null;
    },
    { timeout: 8000, interval: 400 }
  );
  const redeemUrl =
    dest === 'gog'
      ? 'https://www.gog.com/en/redeem'
      : dest === 'microsoft'
        ? 'https://account.microsoft.com/billing/redeem'
        : [...document.querySelectorAll('a[href^="https://promo.legacygames.com/"]')][0]?.href || location.href;
  return {
    status: 'claimed',
    title,
    code: code || undefined,
    redeemUrl,
    // The code itself goes only into the codes list, never into notes or the log.
    message: code ? 'Code saved' : 'Claimed; open the offer page to see the code',
  };
});
