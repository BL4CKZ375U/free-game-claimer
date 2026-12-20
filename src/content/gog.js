// GOG: homepage giveaway banner, and 100%-off products.
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled } = FGC;

  if (location.hostname === 'login.gog.com' || /^\/(en\/)?(login|signin)/.test(location.pathname)) {
    return { status: 'notLoggedIn' };
  }

  const loggedIn = async () => {
    try {
      const r = await fetch('/userData.json', { credentials: 'include' });
      return !!(await r.json()).isLoggedIn;
    } catch {
      return null; // unknown
    }
  };
  const ownedIds = async () => {
    try {
      const r = await fetch(`/user/data/games?t=${Date.now()}`, { credentials: 'include' });
      return ((await r.json()).owned || []).map(String);
    } catch {
      return [];
    }
  };

  const findBanner = () =>
    document.querySelector('#giveaway, giveaway, .giveaway-banner, [class*="giveaway-banner"]') ||
    [...document.querySelectorAll('[class*="giveaway" i], [id*="giveaway" i]')].find(
      (el) => FGC.visible(el) && text(el).length > 10
    );

  const bannerInfo = (banner) => {
    const link = [...banner.querySelectorAll('a[href*="/game/"]')][0];
    const titleEl = banner.querySelector(
      '[class*="title" i], [class*="header" i] h1, h1, h2, h3, strong'
    );
    let title = text(titleEl) || '';
    if (!title || /giveaway|free|claim/i.test(title)) {
      const slug = link?.getAttribute('href')?.match(/\/game\/([^/?#]+)/)?.[1];
      if (slug) title = slug.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
    const img = banner.querySelector('img, source');
    return {
      id: `giveaway-${(link?.getAttribute('href') || title).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`,
      title: title || 'GOG giveaway',
      url: 'https://www.gog.com/en/',
      gameUrl: link ? new URL(link.getAttribute('href'), location.href).href : '',
      image: img?.getAttribute('src') || img?.getAttribute('srcset')?.split(/[\s,]/)[0] || '',
      mode: 'giveaway',
    };
  };

  // ---- Scan: report the homepage giveaway (if any).
  if (task.mode === 'scan') {
    const banner = await waitFor(findBanner, { timeout: 15000 });
    if (!banner) return { status: 'ok', items: [] };
    const info = bannerInfo(banner);
    const t = text(banner);
    if (/success|already in your library|you(?:'ve| have) claimed|in your library/i.test(t)) info.claimed = true;
    return { status: 'ok', items: [info] };
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };
  if ((await loggedIn()) === false) return { status: 'notLoggedIn' };

  const item = task.item || {};

  // ---- Claim the homepage giveaway.
  if (item.mode === 'giveaway' || /^\/(en\/?)?$/.test(location.pathname)) {
    const banner = await waitFor(findBanner, { timeout: 20000 });
    if (!banner) return { status: 'unavailable', message: 'The giveaway has ended' };
    const doneRe = /success|already in your library|you(?:'ve| have) claimed|added to your library|in your library/i;
    if (doneRe.test(text(banner))) return { status: 'owned' };

    const btn = byText('button, a', /add to (your )?library|claim|get (it )?(for )?free|grab it/i, banner).find(
      (b) => !isDisabled(b)
    );
    if (btn) {
      FGC.log('clicking giveaway button');
      click(btn);
    } else {
      FGC.log('no button found, calling the claim endpoint');
      try {
        await fetch('/giveaway/claim', { credentials: 'include' });
      } catch {}
    }
    const ok = await waitFor(async () => {
      await FGC.handleCaptcha();
      return doneRe.test(text(findBanner() || document.body));
    }, { timeout: 30000, interval: 1000 });
    return ok ? { status: 'claimed' } : { status: 'error', message: 'Could not confirm the giveaway claim' };
  }

  // ---- Claim a 100%-off product from its store page.
  const pid = String(item.productId || '');
  if (pid && (await ownedIds()).includes(pid)) return { status: 'owned' };

  const actionBtn = await waitFor(
    () =>
      byText('button, a', /add to (your )?library|get (it )?(for )?free|claim|^free$/i).find(
        (b) => !isDisabled(b) && !/wishlist/i.test(text(b))
      ),
    { timeout: 25000 }
  );
  if (!actionBtn) {
    if (byText('button, a', /in (your )?library|owned|play now|download/i).length) return { status: 'owned' };
    return { status: 'unavailable', message: 'No free claim button on the product page' };
  }

  FGC.log(`clicking "${text(actionBtn)}"`);
  click(actionBtn);
  const ok = await waitFor(async () => {
    await FGC.handleCaptcha();
    if (pid && (await ownedIds()).includes(pid)) return true;
    return byText('button, a, div', /^(in (your )?library|owned)$|added to (your )?library/i).length > 0;
  }, { timeout: 40000, interval: 2000 });
  await sleep(500);
  return ok ? { status: 'claimed' } : { status: 'error', message: 'GOG did not confirm the claim' };
});
