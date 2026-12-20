// IndieGala: freebies listing (scan) and "add to library" on a freebie page (claim).
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, visible, isDisabled } = FGC;

  if (/\/login/.test(location.pathname)) return { status: 'notLoggedIn' };

  const NAV = /^(login|signup|register|search|about|faq|support|contact|terms|privacy|cookies?|blog|news|games?|bundles?|store|library|profile|account|cart|checkout|giveaways?|showcase|page|category|tag|sitemap)$/i;

  // ---- Scan the freebies listing.
  if (task.mode === 'scan') {
    await waitFor(() => document.querySelectorAll('a[href] img').length > 3, { timeout: 30000 });
    // Lazy-loaded grids: scroll to the bottom a few times.
    for (let i = 0; i < 4; i++) {
      window.scrollTo(0, document.body.scrollHeight);
      await sleep(800);
    }
    const found = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      let url;
      try {
        url = new URL(a.getAttribute('href'), location.href);
      } catch {
        continue;
      }
      if (url.hostname !== 'freebies.indiegala.com') continue;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length !== 1 || NAV.test(parts[0])) continue;
      const card = a.closest('[class*="product" i], [class*="item" i], [class*="card" i], li, article') || a;
      const img = card.querySelector('img');
      if (!img) continue;
      const slug = parts[0];
      const title =
        text(card.querySelector('[class*="title" i], h2, h3, h4')) ||
        a.getAttribute('title') ||
        img.getAttribute('alt') ||
        slug.replace(/-/g, ' ');
      if (!found.has(slug)) {
        found.set(slug, {
          id: slug,
          title: title.replace(/\s+/g, ' ').trim().slice(0, 120),
          url: `https://freebies.indiegala.com/${slug}`,
          image: img.getAttribute('data-src') || img.getAttribute('src') || '',
          description: '',
        });
      }
    }
    return { status: 'ok', items: [...found.values()] };
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };

  // ---- Claim a freebie.
  await waitFor(() => document.querySelector('h1, [class*="title" i]'), { timeout: 30000 });
  await FGC.handleCaptcha();

  const ownedRe = /in your library|already (in your library|owned|claimed)|you own this|added to (your )?library/i;
  if (ownedRe.test(text(document.body).slice(0, 20000))) return { status: 'owned' };

  const btn = await waitFor(
    () =>
      byText('a, button', /add to (your )?library|claim( it)?( now)?|get (it )?(for )?free|download for free/i).find(
        (b) => !isDisabled(b)
      ),
    { timeout: 20000 }
  );
  if (!btn) return { status: 'unavailable', message: 'No claim button found (giveaway may have ended)' };

  FGC.log(`clicking "${text(btn)}"`);
  click(btn);

  const outcome = await waitFor(async () => {
    await FGC.handleCaptcha();
    if (ownedRe.test(text(document.body).slice(0, 20000))) return 'claimed';
    if (/thank you|success/i.test(text(document.querySelector('[class*="popup" i], [class*="modal" i], [role="dialog"]'))))
      return 'claimed';
    const loginForm = [...document.querySelectorAll('input[type="password"]')].some(visible);
    if (loginForm || /\/login/.test(location.pathname)) return 'notLoggedIn';
    return null;
  }, { timeout: 30000, interval: 1000 });

  if (outcome === 'claimed') return { status: 'claimed' };
  if (outcome === 'notLoggedIn') return { status: 'notLoggedIn' };
  return { status: 'error', message: 'IndieGala did not confirm the claim' };
});
