// Prime Gaming (gaming.amazon.com, now also served from luna.amazon.com).
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, visible, isDisabled } = FGC;

  if (location.hostname === 'www.amazon.com') {
    // The Amazon sign-in page is only reached when the session is missing.
    return /\/ap\/(signin|mfa|cvf)/.test(location.pathname) ? { status: 'notLoggedIn' } : null;
  }

  const CLAIM = /^(claim|claim game|claim now|get game|get in game content|claim offer)$/i;
  const CLAIMED = /^(claimed|collected|play|play now|install|redeem|view code|copy code)$/i;

  await waitFor(() => document.querySelectorAll('img').length > 5, { timeout: 40000 });
  await sleep(2000);

  const signIn = byText(
    'button, a',
    /^sign in$|^log in$|^sign in to claim$/i
  ).filter((el) => !el.closest('[data-a-target*="item" i]'));
  const accountMenu = document.querySelector(
    '[data-a-target="user-dropdown-first-name-text"], [data-a-target*="user-menu" i], [aria-label*="account" i]'
  );
  if (signIn.length && !accountMenu) return { status: 'notLoggedIn' };

  // Prefer the "Games" filter so in-game loot is ignored.
  const gamesTab = byText('button, a, [role="tab"]', /^(free )?games$/i)[0];
  if (gamesTab) {
    click(gamesTab);
    await sleep(2500);
  }

  // Lazy loading.
  for (let i = 0; i < 6; i++) {
    window.scrollBy(0, window.innerHeight * 1.5);
    await sleep(700);
  }
  window.scrollTo(0, 0);

  const cardOf = (btn) => {
    let el = btn;
    for (let i = 0; i < 8 && el.parentElement; i++) {
      el = el.parentElement;
      if (el.matches('[data-a-target="item-card"], [data-a-target*="offer" i], article, li')) return el;
      if (el.querySelector('img') && el.getBoundingClientRect().height > 120) return el;
    }
    return el;
  };

  const cardTitle = (card) =>
    text(
      card.querySelector(
        '[data-a-target*="title" i], [class*="title" i], h3, h2, h4, p[title]'
      )
    ) ||
    card.querySelector('img[alt]')?.getAttribute('alt') ||
    card.getAttribute('aria-label') ||
    '';

  const cards = () => {
    const list = [];
    const buttons = byText('button, a', new RegExp(`${CLAIM.source}|${CLAIMED.source}`, 'i'));
    for (const b of buttons) {
      const card = cardOf(b);
      const title = cardTitle(card).slice(0, 120);
      if (!title) continue;
      const link = card.querySelector('a[href]:not([href="#"])');
      const img = card.querySelector('img');
      list.push({
        button: b,
        card,
        id: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        title,
        url: link ? new URL(link.getAttribute('href'), location.href).href : location.href,
        image: img?.getAttribute('src') || '',
        claimed: CLAIMED.test(text(b)),
        external: /legacy games|gog\.com|epic games|origin|ubisoft|redeem (on|at)/i.test(text(card)),
      });
    }
    const seen = new Set();
    return list.filter((c) => (seen.has(c.id) ? false : seen.add(c.id)));
  };

  // ---- Scan
  if (task.mode === 'scan') {
    const items = cards().map(({ button, card, ...c }) => ({
      ...c,
      url: c.url,
      note: c.external ? 'Gives a code to redeem on another store' : '',
      external: false, // still claimable: Amazon hands out the code on claim
    }));
    return { status: 'ok', items };
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };

  // ---- Claim
  const want = (task.item?.title || '').toLowerCase();
  let target = cards().find((c) => c.title.toLowerCase() === want) || null;
  if (!target) {
    // Detail page: the claim button stands on its own.
    const solo = byText('button, a', CLAIM).find((b) => !isDisabled(b));
    if (solo) target = { button: solo, title: task.item?.title, claimed: false };
    else if (byText('button, a', CLAIMED).length && !cards().length) return { status: 'owned' };
  }
  if (!target) return { status: 'unavailable', message: 'Offer not found (it may have ended)' };
  if (target.claimed) return { status: 'owned' };

  FGC.log(`claiming "${target.title}"`);
  click(target.button);

  let code = '';
  const ok = await waitFor(async () => {
    await FGC.handleCaptcha();
    // External offers open a dialog with a code.
    const dialog = [...document.querySelectorAll('[role="dialog"], [class*="modal" i]')].find(visible);
    if (dialog) {
      const input = dialog.querySelector('input[value]');
      const m = text(dialog).match(/\b([A-Z0-9]{4,}(?:-[A-Z0-9]{4,}){2,})\b/);
      code = input?.value || m?.[1] || code;
      if (code || /redeem|code/i.test(text(dialog))) return true;
      const inner = byText('button', CLAIM, dialog).find((b) => !isDisabled(b));
      if (inner) click(inner);
    }
    if (target.button.isConnected && CLAIMED.test(text(target.button))) return true;
    const again = cards().find((c) => c.title === target.title);
    return again?.claimed || false;
  }, { timeout: 45000, interval: 1500 });

  if (!ok) return { status: 'error', message: 'Prime Gaming did not confirm the claim' };
  return {
    status: 'claimed',
    message: code ? `Redeem code: ${code}` : '',
  };
});
