// IndieGala freebies: scan the listing (fallback) and add a freebie to the library.
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, visible, isDisabled } = FGC;
  if (window !== window.top) return null;
  const pageFetch = FGC.pageFetch;

  if (/^\/login/.test(location.pathname)) return { status: 'notLoggedIn' };

  // freebies.indiegala.com shows .header-top-notlogged inside .header-top-user when signed
  // out, and a product page's "ADD TO LIBRARY" is then a login link
  // (.developer-product-download-button-login).
  // Three signals, most reliable first: the page's own server-written
  // `const userIsLogged = true|false`, the header, then the "log in to add" button.
  const signals = () => {
    let script = null;
    for (const s of document.querySelectorAll('script:not([src])')) {
      const m = s.textContent.match(/\buserIsLogged\s*=\s*(true|false)\b/);
      if (m) {
        script = m[1] === 'true';
        break;
      }
    }
    const user = document.querySelector('.header-top-user');
    const header = user ? !user.querySelector('.header-top-notlogged') : document.querySelector('#main-menu-user > .logged') ? true : null;
    const loginButton = !!document.querySelector('.developer-product-download-button-login');
    return { script, header, loginButton };
  };
  const loginState = () => {
    const s = signals();
    if (s.script !== null) return s.script;
    if (s.header !== null) return s.header;
    return s.loginButton ? false : null;
  };
  const describeSignals = () => {
    const s = signals();
    const yn = (v) => (v === null ? 'not found' : v ? 'logged in' : 'logged out');
    return `page script: ${yn(s.script)}, header: ${yn(s.header)}, "log in to add" button: ${s.loginButton ? 'shown' : 'not shown'}`;
  };

  /* --------------------------------------------------- scan (fallback) */
  if (task.mode === 'scan') {
    const cards = () => document.querySelector('.products-col-inner');
    await waitFor(() => cards() || FGC.detectCaptcha(), { timeout: 30000 });
    if (await FGC.handleCaptcha()) await waitFor(cards, { timeout: 30000 });
    const items = [];
    for (const card of document.querySelectorAll('.products-col-inner')) {
      const a = /** @type {HTMLAnchorElement | null} */ (card.querySelector('a.fit-click, a[href]'));
      const href = a?.href || '';
      const slug = (() => {
        try {
          return new URL(href).pathname.replace(/^\/+|\/+$/g, '');
        } catch {
          return '';
        }
      })();
      // textContent, not innerText: the listing shows titles in CSS uppercase.
      const title = (card.querySelector('.product-title')?.textContent || '').replace(/\s+/g, ' ').trim();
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
    // None at all means the page didn't load or changed: an error keeps the last list.
    if (!items.length) return { status: 'error', message: 'No freebies found on the freebies page' };
    return { status: 'ok', items, loggedIn: loginState() };
  }

  /* ------------------------------------------- the daily Wheel of Fortune */
  if (task.mode === 'wheel') {
    const SPUN = 'fgc-ig-wheel'; // this tab only: the prize of a spin that's waiting to be confirmed
    const spun = sessionStorage.getItem(SPUN);
    sessionStorage.removeItem(SPUN);
    // The page starts as "not logged in" for everyone and corrects itself.
    if (!(await waitFor(() => document.querySelector('#main-menu-user > .logged'), { timeout: 20000 }))) return { status: 'notLoggedIn' };
    const menu = () => document.querySelector('.menu-fortune-wheel');
    const ready = () => /** @type {HTMLElement | null} */ (document.querySelector('.menu-fortune-wheel a'));
    await waitFor(menu, { timeout: 10000 });
    if (!menu()) return { status: 'unavailable', message: 'No wheel on the page' };
    // "Congrats!" shows even when the spin failed, so only the menu of a fresh page counts.
    await waitFor(ready, { timeout: 5000 }); // in case the link is added a little later
    if (spun !== null) return ready() ? { status: 'error', message: 'IndieGala did not confirm the spin' } : { status: 'claimed', prize: spun };
    if (!ready()) return { status: 'owned' };
    const button = () => /** @type {HTMLElement | null} */ (document.querySelector('.fortune-wheel-outer button'));
    // It opens by itself after a second or so; otherwise the menu opens it.
    if (!(await waitFor(button, { timeout: 5000 }))) click(ready());
    if (!(await waitFor(button, { timeout: 8000 }))) return { status: 'error', message: 'The wheel did not open' };
    click(button());
    const prize = await waitFor(() => document.querySelector('.fortune-wheel-results h4')?.textContent?.trim(), { timeout: 5000 });
    // Set only now: a page that reloads by itself before this must not count as a spin.
    sessionStorage.setItem(SPUN, String(prize || '').replace(/^[^:]*:\s*/, '').slice(0, 80));
    await waitFor(() => !ready(), { timeout: 15000, interval: 1000 });
    location.reload();
    return null; // the reloaded page runs this script again
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };

  await waitFor(() => document.querySelector('.header-top-user, #main-menu-user, h1'), { timeout: 30000 });
  if (await FGC.handleCaptcha()) await sleep(2000);
  if (loginState() === false) {
    // Reload once first: a session started on www.indiegala.com can take a page load
    // to reach freebies.indiegala.com.
    const key = `fgc-ig-reloaded:${location.pathname}`;
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      FGC.log('the page looks logged out; reloading it once');
      location.reload();
      return null; // the reloaded page runs this script again
    }
    sessionStorage.removeItem(key);
    return { status: 'notLoggedIn', message: `IndieGala's freebies page says you're logged out (${describeSignals()})` };
  }
  // An ended or unknown freebie answers with IndieGala's 404 page, but so does the site
  // during outages: an error (retried), not a permanent "unavailable".
  if (/^404\b/.test(document.title.trim())) {
    return { status: 'error', message: 'IndieGala answered 404 (the freebie ended, or the site is down)' };
  }

  const slug = location.pathname.replace(/^\/+|\/+$/g, '');
  // The product's id is in its main image path; the page's og:image is that image
  // (other products' images appear further down the page).
  const PRODUCT = /\/imgs\/devs\/freebies\/products\/([0-9a-f-]{36})\//i;
  const productId =
    task.item?.productId ||
    /** @type {HTMLMetaElement | null} */ (document.querySelector('meta[property="og:image"]'))?.content?.match(PRODUCT)?.[1] ||
    document.querySelector('.developer-product-main-img img')?.getAttribute('data-img-src')?.match(PRODUCT)?.[1] ||
    '';
  const csrf =
    /** @type {HTMLInputElement | null} */ (document.querySelector('input[name="csrfmiddlewaretoken"]'))?.value ||
    document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1] ||
    '';

  // The page's own "add to library" request: {"status":"ok"} new, "added" owned, "login" signed out.
  if (productId && csrf && slug) {
    try {
      const r = await pageFetch(`/developers/ajax/add-to-library/${productId}/${slug}/freebies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': csrf,
          'X-CSRF-Token': csrf,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      // Signed out it answers 200 {"status":"login","code":"e100"}; a 403 is Django's
      // CSRF rejection (an HTML page), which says nothing about the login.
      if (r.status === 401) return { status: 'notLoggedIn', message: 'IndieGala answered 401 to the add-to-library request' };
      const body = await r.json().catch(() => null);
      if (body?.status === 'ok') return { status: 'claimed' };
      if (body?.status === 'added') return { status: 'owned' };
      if (body?.status === 'login') return { status: 'notLoggedIn', message: 'IndieGala answered "log in" to the add-to-library request' };
      FGC.log(`unexpected answer ${r.status} ${body ? JSON.stringify(body).slice(0, 120) : '(not JSON)'}; trying the button`);
    } catch (e) {
      FGC.log(`request failed (${e.message}); trying the button`);
    }
  }

  // Fallback: the page's button.
  const ownedRe = /in your library|already (in your library|owned|claimed)|you own this/i;
  if (ownedRe.test(text(document.body).slice(0, 20000))) return { status: 'owned' };
  const btn = await waitFor(
    () =>
      byText('a, button', /add to (your )?library|claim( it)?( now)?|get (it )?(for )?free/i).find(
        (b) => !isDisabled(b) && !b.matches('.developer-product-download-button-login')
      ),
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
