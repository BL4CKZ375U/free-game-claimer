// IndieGala freebies: scan the listing (fallback) and add a freebie to the library.
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, visible, isDisabled } = FGC;
  if (window !== window.top) return null;
  const pageFetch = FGC.pageFetch;

  if (/^\/login/.test(location.pathname)) return { status: 'notLoggedIn' };

  // freebies.indiegala.com shows .header-top-notlogged inside .header-top-user when signed out.
  const loginState = () => {
    const user = document.querySelector('.header-top-user');
    if (user) return !user.querySelector('.header-top-notlogged');
    return document.querySelector('#main-menu-user > .logged') ? true : null;
  };

  /* --------------------------------------------------- scan (fallback) */
  if (task.mode === 'scan') {
    await waitFor(() => document.querySelector('.products-col-inner, a[href] img'), { timeout: 30000 });
    await FGC.handleCaptcha();
    const items = [];
    for (const card of document.querySelectorAll('.products-col-inner')) {
      const a = card.querySelector('a.fit-click, a[href]');
      const href = a?.href || '';
      const slug = (() => {
        try {
          return new URL(href).pathname.replace(/^\/+|\/+$/g, '');
        } catch {
          return '';
        }
      })();
      const title = text(card.querySelector('.product-title')) || a?.getAttribute('title') || '';
      const img = card.querySelector('img');
      const src = img?.getAttribute('data-img-src') || img?.getAttribute('src') || '';
      if (!slug || slug.includes('/') || !title) continue;
      items.push({
        id: slug,
        title,
        url: `https://freebies.indiegala.com/${slug}`,
        image: src,
        productId: src.match(/\/products\/([0-9a-f-]{36})\//i)?.[1] || '',
      });
    }
    return { status: 'ok', items, loggedIn: loginState() };
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };

  await waitFor(() => document.querySelector('.header-top-user, #main-menu-user, h1'), { timeout: 30000 });
  if (await FGC.handleCaptcha()) await sleep(2000);
  if (loginState() === false) return { status: 'notLoggedIn' };

  const slug = location.pathname.replace(/^\/+|\/+$/g, '');
  const html = document.documentElement.innerHTML;
  const productId =
    task.item?.productId || html.match(/\/imgs\/devs\/freebies\/products\/([0-9a-f-]{36})\//i)?.[1] || '';
  const csrf =
    document.querySelector('input[name="csrfmiddlewaretoken"]')?.value ||
    document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1] ||
    '';

  // The page's own "add to library" request: {"status":"ok"} new, "added" owned, "login" signed out.
  if (productId && csrf && slug) {
    try {
      const r = await pageFetch(`/developers/ajax/add-to-library/${productId}/${slug}/freebies`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': csrf,
          'X-CSRF-Token': csrf,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      if (r.status === 401 || r.status === 403) return { status: 'notLoggedIn' };
      const body = await r.json().catch(() => null);
      if (body?.status === 'ok') return { status: 'claimed' };
      if (body?.status === 'added') return { status: 'owned' };
      if (body?.status === 'login') return { status: 'notLoggedIn' };
      FGC.log(`unexpected answer ${r.status} ${JSON.stringify(body).slice(0, 120)}; trying the button`);
    } catch (e) {
      FGC.log(`request failed (${e.message}); trying the button`);
    }
  }

  // Fallback: the page's button.
  const ownedRe = /in your library|already (in your library|owned|claimed)|you own this/i;
  if (ownedRe.test(text(document.body).slice(0, 20000))) return { status: 'owned' };
  const btn = await waitFor(
    () => byText('a, button', /add to (your )?library|claim( it)?( now)?|get (it )?(for )?free/i).find((b) => !isDisabled(b)),
    { timeout: 15000 }
  );
  if (!btn) return { status: 'unavailable', message: 'No claim button (the freebie may have ended)' };
  click(btn);
  const outcome = await waitFor(
    () => {
      if (ownedRe.test(text(document.body).slice(0, 20000)) || /added to (your )?library/i.test(text(document.body))) return 'claimed';
      if ([...document.querySelectorAll('input[type="password"]')].some(visible)) return 'notLoggedIn';
      return null;
    },
    { timeout: 30000, interval: 1000 }
  );
  if (outcome) return { status: outcome };
  return { status: 'error', message: 'IndieGala did not confirm the claim' };
});
