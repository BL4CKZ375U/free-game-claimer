// Fab (Unreal Engine assets) "Limited-Time Free" listings. Fab renders its pages on
// the server and embeds the data it used as JSON (#js-json-data-prefetched-data):
// the account state (/i/users/me) and, on /limited-time-free, the free listings.
// That JSON is read first; the visible page is the fallback.
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled } = FGC;
  if (window !== window.top) return null;

  const NOT_LOGGED_IN = 'Not signed in to Fab';
  // Titles as written (innerText would apply CSS text-transform).
  const plain = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  // Parsed once; JSON.parse only, nothing from it is ever put into the page.
  let prefetched;
  const pageData = () => {
    if (prefetched === undefined) {
      try {
        prefetched = JSON.parse(document.getElementById('js-json-data-prefetched-data')?.textContent || 'null');
      } catch {
        prefetched = null;
      }
    }
    return prefetched;
  };
  const getJson = async (path) => {
    try {
      const r = await FGC.pageFetch(path, { headers: { Accept: 'application/json' } });
      return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null };
    } catch {
      return { status: 0, body: null };
    }
  };

  /** true / false, or null when it can't be told. */
  async function signedIn() {
    const me = pageData()?.['/i/users/me'];
    if (me && typeof me.isAnonymous === 'boolean') return !me.isAnonymous;
    const r = await getJson('/i/users/me');
    if (r.status === 401 || r.status === 403) return false;
    if (r.body && typeof r.body.isAnonymous === 'boolean') return !r.body.isAnonymous;
    // The header's avatar button is labelled "Sign in" only for a signed-out visitor.
    if (document.querySelector('button[aria-label="Sign in" i]')) return false;
    if (byText('header a, header button, nav a, nav button', /^(sign in|log in)$/i).length) return false;
    return null;
  }

  await waitFor(() => document.querySelector('header, nav, h1, #js-json-data-prefetched-data'), { timeout: 30000 });
  if (await FGC.handleCaptcha()) await sleep(2000);

  /* ------------------------------------------------------------- scan */
  const largest = (thumbs) => {
    const images = (Array.isArray(thumbs) ? thumbs : []).flatMap((t) => (Array.isArray(t?.images) ? t.images : []));
    const best = images.filter((i) => typeof i?.url === 'string').sort((a, b) => (b.width || 0) - (a.width || 0))[0];
    return best?.url || (typeof thumbs?.[0]?.mediaUrl === 'string' ? thumbs[0].mediaUrl : '');
  };
  const endOf = (listing) =>
    (listing.licenses || []).map((l) => l?.priceTier?.discountEndDate).find((d) => typeof d === 'string') || null;
  function fromBlade(blade) {
    const tiles = Array.isArray(blade?.tiles) ? blade.tiles : null;
    if (!tiles) return null;
    const items = [];
    for (const tile of tiles) {
      const l = tile?.listing;
      const title = typeof l?.title === 'string' ? l.title.trim() : '';
      if (!l || !UUID.test(l.uid || '') || !title) continue;
      items.push({
        id: l.uid,
        title,
        url: `https://www.fab.com/listings/${l.uid}`,
        image: largest(l.thumbnails),
        endDate: endOf(l),
        note: 'Limited-time free asset',
      });
    }
    return items;
  }
  function fromPage() {
    const seen = new Map();
    for (const a of document.querySelectorAll('a[href*="/listings/"]')) {
      const id = a.getAttribute('href').match(/\/listings\/([0-9a-f-]{36})(?:[/?#]|$)/i)?.[1];
      if (!id || !UUID.test(id)) continue;
      // The title link's own text is the title; its aria-label adds "by <seller>".
      const title = plain(a.querySelector('.fabkit-Typography-ellipsisWrapper')) || plain(a);
      // The card: the nearest ancestor holding an image and links to this listing only.
      let card = a.parentElement;
      while (card && card !== document.body) {
        const ids = new Set([...card.querySelectorAll('a[href*="/listings/"]')].map((x) => x.getAttribute('href').match(/[0-9a-f-]{36}/i)?.[0]));
        if (ids.size > 1) {
          card = null;
          break;
        }
        if (card.querySelector('img')) break;
        card = card.parentElement;
      }
      const image = card && card !== document.body ? card.querySelector('img')?.getAttribute('src') || '' : '';
      const prev = seen.get(id);
      if (prev) {
        if (!prev.image && image) prev.image = image;
        continue;
      }
      if (!title || title.length > 140) continue;
      seen.set(id, { id, title, url: `https://www.fab.com/listings/${id}`, image, note: 'Limited-time free asset' });
    }
    return [...seen.values()];
  }

  if (task.mode === 'scan') {
    let items = fromBlade(pageData()?.['/i/blades/free_content_blade']);
    if (!items?.length) {
      const r = await getJson('/i/blades/free_content_blade');
      items = fromBlade(r.body);
    }
    if (!items?.length) {
      await waitFor(() => document.querySelector('a[href*="/listings/"]'), { timeout: 20000 });
      await sleep(1000);
      items = fromPage();
    }
    if (!items.length) return { status: 'error', message: 'No limited-time free listings found on the page' };
    // Listing is public; whether claiming can work is decided per claim.
    return { status: 'ok', items };
  }

  /* ------------------------------------------------------------ claim */
  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };
  const listingId = location.pathname.match(/\/listings\/([0-9a-f-]{36})/i)?.[1] || '';
  if (/^page not found/i.test(document.title) || (!listingId && !document.querySelector('h1'))) {
    return { status: 'unavailable', message: 'The listing page is gone' };
  }
  const login = await signedIn();
  if (login === false) return { status: 'notLoggedIn', message: NOT_LOGGED_IN };

  await waitFor(() => document.querySelector('h1'), { timeout: 20000 });
  const ownedRe = /^(saved in my library|in my library|view in library|download|open in launcher)$/i;
  if (byText('button, a', ownedRe).length) return { status: 'owned' };

  // Free right now? Fab's own price data for this listing (public, same site) decides,
  // so a struck-through original price next to "Free" can't be misread.
  let free = null;
  if (listingId) {
    const r = await getJson(`/i/listings/${listingId}/prices-infos`);
    const offers = Array.isArray(r.body?.offers) ? r.body.offers : null;
    if (offers?.length) free = offers.some((o) => o?.discountedPrice === 0 || o?.price === 0);
  }
  if (free === false) return { status: 'notFree', message: 'Fab lists no free licence for this listing now' };

  // The licence picker (live markup: button#license-select, "Personal · Free*" preselected).
  // If it shows a licence that isn't free, open it and pick a free Personal one.
  const licenseBtn = document.querySelector('#license-select, button[aria-haspopup][id*="license" i]');
  if (licenseBtn && !/\bfree\b/i.test(text(licenseBtn))) {
    click(licenseBtn);
    await sleep(800);
    const options = byText('[role="option"], [role="menuitem"], [role="menuitemradio"], [role="radio"], li', /personal/i);
    const pick = options.find((o) => /\bfree\b/i.test(text(o))) || options[0];
    if (pick) {
      click(pick);
      await sleep(800);
    }
  } else if (!licenseBtn) {
    // Older layout: licences as labels / radios.
    const personal = byText('label, [role="radio"], [role="option"]', /^personal\b/i)[0];
    if (personal) {
      click(personal);
      await sleep(800);
    }
  }

  const add = await waitFor(
    () => byText('button', /^(add to my library|get|claim|free)$/i).find((b) => !isDisabled(b)),
    { timeout: 20000 }
  );
  if (!add) {
    if (login === null && (await signedIn()) === false) return { status: 'notLoggedIn', message: NOT_LOGGED_IN };
    // Kept retryable and visible: Fab may label the signed-in button differently.
    return { status: 'error', message: 'No free "Add to My Library" button found on the page' };
  }
  // Without Fab's price data, never confirm a button whose own area shows a price
  // (struck-through prices excluded).
  if (free === null) {
    const area = add.closest('section, aside, form') || add.parentElement || add;
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
    let shown = '';
    while (walker.nextNode()) {
      if (!walker.currentNode.parentElement?.closest('s, del, [style*="line-through"]')) shown += ` ${walker.currentNode.nodeValue}`;
    }
    if (/[$€£]\s?[1-9]/.test(shown)) return { status: 'notFree', message: 'The listing shows a price' };
  }
  click(add);
  const ok = await waitFor(
    async () => {
      await FGC.handleCaptcha();
      for (const b of byText('[role="dialog"] button', /^(accept|i agree|continue|add to my library)$/i)) click(b);
      return byText('button, a', ownedRe).length > 0 || /added to (your|my) library/i.test(text(document.body));
    },
    { timeout: 40000, interval: 1500 }
  );
  return ok ? { status: 'claimed' } : { status: 'error', message: 'Fab did not confirm the claim' };
});
