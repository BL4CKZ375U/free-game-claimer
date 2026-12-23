// Prime Gaming, now on Amazon Luna (luna.amazon.com/claims, or a regional Luna site).
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled, visible } = FGC;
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
  const destinationOfSlug = (slug) => DESTINATIONS.find(([suffix]) => slug.endsWith(suffix))?.[1] || null;
  const destinationOf = (href) =>
    destinationOfSlug((href || '').split('/claims/')[1]?.split('/dp/')[0]?.split('?')[0] || '');
  const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const NOT_LOGGED_IN = 'Not signed in to Amazon';

  /* ------------------------------------------------- Luna's own lookup */
  // The claims page loads its offers and the account state from one GraphQL query on
  // its own origin, with the csrf token from the page's HTML. Asking it directly works
  // even when the page's app can't render, and tells signed out from "no Prime"
  // without guessing from buttons. Only the three account flags are requested.
  const QUERY = `query FgcFreeGames($pageSize: Int) {
  currentUser { isSignedIn isAmazonPrime isTwitchPrime }
  games: items(collectionType: FREE_GAMES, pageSize: $pageSize) {
    items {
      id isDirectEntitlement
      assets { title externalClaimLink cardMedia { defaultMedia { src1x } } }
      offers { startTime endTime offerSelfConnection { eligibility { offerState isClaimed canClaim } } }
    }
  }
}`;

  function offerFromApi(raw) {
    const assets = raw?.assets || {};
    const title = typeof assets.title === 'string' ? assets.title.trim() : '';
    if (!title) return null;
    // externalClaimLink is gaming.amazon.com/<slug>/dp/<item>?ref_=…; its page on Luna is /claims/<slug>/dp/<item>.
    let slug = '';
    let path = '';
    try {
      const m = new URL(assets.externalClaimLink).pathname.replace(/^\/claims/, '').match(/^\/([^/]+)\/dp\/([^/]+)\/?$/);
      if (m) {
        slug = m[1];
        path = `/claims/${m[1]}/dp/${m[2]}`;
      }
    } catch {}
    const internal = raw.isDirectEntitlement === true;
    const destination = internal ? 'aga' : destinationOfSlug(slug);
    if (!destination || (!internal && !path)) return null;
    const offers = Array.isArray(raw.offers) ? raw.offers : [];
    const known = offers.map((o) => o?.offerSelfConnection?.eligibility).filter((e) => e && typeof e.isClaimed === 'boolean');
    const live = known.filter((e) => e.offerState === 'LIVE');
    const now = Date.now();
    const current = offers.find((o) => !o?.endTime || Date.parse(o.endTime) > now) || offers[0] || {};
    const start = Date.parse(current.startTime || '');
    const image = assets.cardMedia?.defaultMedia?.src1x;
    return {
      id: `${destination}:${slugify(title)}`,
      title,
      url: location.origin + (internal ? '/claims/home' : path),
      image: typeof image === 'string' ? image : '',
      endDate: typeof current.endTime === 'string' ? current.endTime : null,
      status: start > now ? 'upcoming' : 'available',
      mode: internal ? 'internal' : 'external',
      destination,
      claimed: (live.length ? live : known).some((e) => e.isClaimed),
      canClaim: known.some((e) => e.canClaim === true),
    };
  }

  async function lunaLookup() {
    const csrf = (await waitFor(() => /** @type {HTMLInputElement | null} */ (document.querySelector('input[name="csrf-key"]'))?.value, { timeout: 8000, interval: 250 })) || '';
    if (!csrf) return null;
    try {
      const r = await FGC.pageFetch('/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'csrf-token': csrf, 'client-id': 'CarboniteApp' },
        body: JSON.stringify({ operationName: 'FgcFreeGames', variables: { pageSize: 200 }, query: QUERY }),
      });
      if (!r.ok) {
        FGC.log(`Luna's offer lookup answered ${r.status}; reading the page instead`);
        return null;
      }
      const body = await r.json();
      const user = body?.data?.currentUser;
      const list = body?.data?.games?.items;
      if (!user || typeof user.isSignedIn !== 'boolean' || !Array.isArray(list)) {
        FGC.log("Luna's offer lookup had an unexpected answer; reading the page instead");
        return null;
      }
      return { user, offers: list.map(offerFromApi).filter(Boolean) };
    } catch (e) {
      FGC.log(`Luna's offer lookup failed (${e.message}); reading the page instead`);
      return null;
    }
  }
  const publicItem = ({ canClaim, ...rest }) => rest;

  /* ------------------------------------------------------ page state */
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
  // Luna is a single-page app: #root stays empty until its scripts (from Amazon's CDN) run.
  const rendered = () => (document.getElementById('root')?.childElementCount || 0) > 0;
  const fallbackError = () => {
    const el = document.querySelector('.fallback-error');
    return el && visible(el) ? text(el.querySelector('h1')) || 'Luna reports technical difficulties' : null;
  };
  async function waitForApp() {
    const ok = await waitFor(() => rendered() || !!fallbackError(), { timeout: 20000, interval: 300 });
    const err = fallbackError();
    if (err) return { status: 'error', message: `Luna: ${err}` };
    if (!ok) return { status: 'error', message: "Luna's page did not render (its app scripts did not load)" };
    return null;
  }

  /* ---------------------------------------------- account state first */
  const api = await lunaLookup();
  if (api?.user.isSignedIn === false) {
    // A rendered page gets a moment to contradict the lookup with a signed-in menu.
    const dom = await waitFor(() => (loginState() === null ? null : String(loginState())), { timeout: 6000, interval: 300 });
    if (dom !== 'true') {
      // Offers are public: a scan still lists them, without claim state.
      return task.mode === 'scan'
        ? { status: 'notLoggedIn', message: NOT_LOGGED_IN, items: api.offers.map(publicItem) }
        : { status: 'notLoggedIn', message: NOT_LOGGED_IN };
    }
    FGC.log("Luna's lookup said signed out, but the page shows a signed-in user; going by the page");
  } else if (
    api?.user.isSignedIn === true &&
    api.user.isAmazonPrime === false &&
    api.user.isTwitchPrime === false &&
    !api.offers.some((o) => o.canClaim)
  ) {
    return { status: 'noPrime', message: 'This Amazon account has no Prime membership' };
  }

  if (task.mode === 'scan' && api?.user.isSignedIn === true && api.offers.length) {
    return { status: 'ok', items: api.offers.map(publicItem) };
  }
  if (task.mode !== 'scan' && task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };

  /* ------------------------------------------ the page itself from here */
  const notRendered = await waitForApp();
  if (notRendered) return notRendered;
  if (!api) {
    const signedIn = await waitFor(() => (loginState() === null ? null : String(loginState())), { timeout: 20000 });
    if (signedIn === 'false') return { status: 'notLoggedIn', message: NOT_LOGGED_IN };
    await sleep(800);
    if (!hasPrime()) return { status: 'noPrime', message: 'This Amazon account has no Prime membership' };
  }

  const isDetailsPage = /\/claims\/[^/]+\/dp\//.test(location.pathname);

  /* --------------------------------------------- claims page: offer list */
  async function offerList() {
    const gamesTab = await waitFor(() => document.querySelector('button[data-type="Game"]'), { timeout: 10000 });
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
  // textContent: titles as written, whatever CSS text-transform shows.
  const cardTitle = (card) => (card.querySelector('.item-card-details__body__primary')?.textContent || '').replace(/\s+/g, ' ').trim();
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

  const item = task.item || /** @type {NonNullable<FgcTask["item"]>} */ ({});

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
      for (const input of document.querySelectorAll('input')) {
        if (input.type === 'hidden') continue;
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
        : /** @type {HTMLAnchorElement | null} */ (document.querySelector('a[href^="https://promo.legacygames.com/"]'))?.href || location.href;
  return {
    status: 'claimed',
    title,
    code: code || undefined,
    redeemUrl,
    // The code itself goes only into the codes list, never into notes or the log.
    message: code ? 'Code saved' : 'Claimed; open the offer page to see the code',
  };
});
