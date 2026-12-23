// GOG: giveaways, 100%-off products, redeeming codes, and opting out of marketing email.
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled, setValue } = FGC;
  if (window !== window.top) return null;
  const pageFetch = FGC.pageFetch;

  if (location.hostname === 'login.gog.com' || /^\/(en\/)?(login|signin)/.test(location.pathname)) {
    return { status: 'notLoggedIn' };
  }

  const json = async (url, init) => {
    const r = await pageFetch(url, { credentials: 'include', headers: { Accept: 'application/json' }, ...init });
    const body = await r.text();
    let data = {};
    try {
      data = body.trim() ? JSON.parse(body) : {};
    } catch {}
    return { status: r.status, ok: r.ok, data };
  };
  // From a gog.com page, /giveaway/status answers 401 only when signed out (404 = no giveaway).
  const signedIn = async () => {
    try {
      const r = await json('/giveaway/status');
      if (r.status === 401 || r.status === 403) return false;
      return r.ok || r.status === 404 ? true : null;
    } catch {
      return null;
    }
  };
  const ownedIds = async () => {
    try {
      const r = await json(`/user/data/games?t=${Date.now()}`);
      return Array.isArray(r.data.owned) ? new Set(r.data.owned.map(String)) : null;
    } catch {
      return null;
    }
  };

  /* --------------------------------------------------- scan (fallback) */
  if (task.mode === 'scan') {
    const banner = await waitFor(
      () => document.querySelector('#giveaway, giveaway, [class*="giveaway-banner"], [class*="giveaway__"]'),
      { timeout: 15000 }
    );
    if (!banner) return { status: 'ok', items: [] };
    const link = banner.querySelector('a[href*="/game/"]');
    const slug = link?.getAttribute('href')?.match(/\/game\/([^/?#]+)/)?.[1] || '';
    const title =
      text(banner.querySelector('[class*="title" i]')) ||
      slug.split(/[_-]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') ||
      'GOG giveaway';
    const status = await json('/giveaway/status').catch(() => null);
    return {
      status: 'ok',
      items: [
        {
          id: `giveaway:${slug || title}`,
          title,
          url: slug ? `https://www.gog.com/en/game/${slug}` : 'https://www.gog.com/en/',
          image: banner.querySelector('img')?.getAttribute('src') || '',
          mode: 'giveaway',
          claimed: status?.data?.isClaimed === true,
        },
      ],
    };
  }

  /* ----------------------------------------------------- redeem a code */
  if (task.mode === 'redeem') {
    const code = task.data?.code;
    if ((await signedIn()) === false) return { status: 'notLoggedIn' };
    const input = await waitFor(() => document.querySelector('#codeInput, input[name*="code" i], input[placeholder*="code" i]'), {
      timeout: 25000,
    });
    if (!input || !code) return { status: 'error', message: 'Redeem form not found' };
    const before = await ownedIds();
    setValue(input, code);
    // Two steps: "Continue" shows the product, "Redeem" adds it.
    for (let step = 0; step < 4; step++) {
      await sleep(1500);
      if (document.querySelector('.success-message')) return { status: 'claimed' };
      const btn = byText('button', /^(continue|redeem|next)$/i).find((b) => !isDisabled(b));
      if (btn) click(btn);
    }
    const ok = await waitFor(
      async () => {
        if (document.querySelector('.success-message')) return true;
        const now = before && (await ownedIds());
        return now ? [...now].some((id) => !before.has(id)) : false;
      },
      { timeout: 20000, interval: 1500 }
    );
    if (ok) return { status: 'claimed' };
    const err = text(document.querySelector('[class*="error" i]'));
    if (/already/i.test(err)) return { status: 'owned' };
    return { status: 'error', message: err.slice(0, 150) || 'GOG did not confirm the redeem' };
  }

  /* ------------------------------------------- opt out of marketing mail */
  if (task.mode === 'unsubscribe') {
    if ((await signedIn()) === false) return { status: 'notLoggedIn' };
    await waitFor(() => document.querySelectorAll('input[type="checkbox"]').length, { timeout: 20000 });
    let changed = 0;
    for (const li of document.querySelectorAll('li, label, [class*="subscription" i]')) {
      if (!/promotions and hot deals|trusted partners|marketing/i.test(text(li))) continue;
      const box = /** @type {HTMLInputElement | null} */ (li.querySelector('input[type="checkbox"]'));
      if (box?.checked) {
        click(li.querySelector('label') || box);
        changed++;
        await sleep(800);
      }
    }
    return { status: 'ok', message: `${changed} subscription(s) turned off` };
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };
  const loggedIn = await signedIn();
  if (loggedIn === false) return { status: 'notLoggedIn' };
  const item = task.item || /** @type {NonNullable<FgcTask["item"]>} */ ({});

  /* ---------------------------------------------------- giveaway claim */
  if (item.mode === 'giveaway') {
    const status = await json('/giveaway/status');
    if (status.status === 404) return { status: 'unavailable', message: 'The giveaway has ended' };
    if (status.data?.isClaimed === true) return { status: 'owned' };
    // GET, as GOG's own button does (a POST without its CSRF token is refused).
    const r = await json('/giveaway/claim');
    if (r.status === 401 || r.status === 403) return { status: 'notLoggedIn' };
    if (r.ok && Object.keys(r.data || {}).length === 0) return { status: 'claimed' };
    if (/already\s+claimed/i.test(r.data?.message || '')) return { status: 'owned' };
    const after = await json('/giveaway/status');
    if (after.data?.isClaimed === true) return { status: 'claimed' };
    return { status: 'error', message: r.data?.message || `GOG answered ${r.status}` };
  }

  /* ------------------------------------------- 100%-off product claim */
  const pid = String(item.productId || '');
  const before = await ownedIds();
  if (pid && before?.has(pid)) return { status: 'owned' };

  const actionBtn = await waitFor(
    () =>
      byText('button, a', /add to (your )?library|get (it )?(for )?free|^claim$/i).find(
        (b) => !isDisabled(b) && !/wishlist|cart/i.test(text(b))
      ),
    { timeout: 25000 }
  );
  if (!actionBtn) {
    if (byText('button, a', /in (your )?library|^owned$/i).length) return { status: 'owned' };
    return { status: 'unavailable', message: 'No free claim button on the product page' };
  }
  FGC.log(`clicking "${text(actionBtn)}"`);
  click(actionBtn);
  const ok = await waitFor(
    async () => {
      await FGC.handleCaptcha();
      const now = await ownedIds();
      if (pid && now?.has(pid)) return true;
      if (!pid && before && now && [...now].some((id) => !before.has(id))) return true;
      return byText('button, a, div', /^(in (your )?library|owned)$|added to (your )?library/i).length > 0;
    },
    { timeout: 40000, interval: 2000 }
  );
  return ok ? { status: 'claimed' } : { status: 'error', message: 'GOG did not confirm the claim' };
});
