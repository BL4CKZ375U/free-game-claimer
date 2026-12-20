// Fab (Unreal Engine assets) "Limited-Time Free" listings. Experimental: Fab's
// markup isn't documented, so this goes by visible labels.
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled } = FGC;
  if (window !== window.top) return null;

  await waitFor(() => document.querySelector('header, nav'), { timeout: 30000 });
  if (await FGC.handleCaptcha()) await sleep(2000);
  const signedOut = () => byText('header a, header button, nav a, nav button', /^(sign in|log in)$/i).length > 0;

  if (task.mode === 'scan') {
    await waitFor(() => document.querySelector('a[href*="/listings/"]'), { timeout: 30000 });
    await sleep(1500);
    const seen = new Map();
    for (const a of document.querySelectorAll('a[href*="/listings/"]')) {
      const id = a.getAttribute('href').match(/\/listings\/([0-9a-f-]{36})/i)?.[1];
      if (!id || seen.has(id)) continue;
      const card = a.closest('li, article, [class*="card" i]') || a;
      const title = text(card.querySelector('h2, h3, [class*="title" i]')) || a.getAttribute('aria-label') || text(a);
      if (!title || title.length > 140) continue;
      seen.set(id, {
        id,
        title,
        url: `https://www.fab.com/listings/${id}`,
        image: card.querySelector('img')?.getAttribute('src') || '',
        note: 'Limited-time free asset',
      });
    }
    return { status: 'ok', items: [...seen.values()], loggedIn: signedOut() ? false : null };
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };
  await waitFor(() => document.querySelector('h1'), { timeout: 30000 });
  if (signedOut()) return { status: 'notLoggedIn' };

  const ownedRe = /^(saved in my library|in my library|view in library|download)$/i;
  if (byText('button, a', ownedRe).length) return { status: 'owned' };

  // Free licences sometimes need choosing first (e.g. "Personal").
  const personal = byText('label, [role="radio"], button', /^personal\b/i)[0];
  if (personal) {
    click(personal);
    await sleep(800);
  }

  const add = await waitFor(
    () => byText('button', /^(add to my library|get|claim|free)$/i).find((b) => !isDisabled(b)),
    { timeout: 20000 }
  );
  if (!add) return { status: 'unavailable', message: 'No free "Add to My Library" button' };
  // Never confirm anything that shows a price.
  if (/[$€£]\s?[1-9]/.test(text(add.closest('section, aside, div') || add))) {
    return { status: 'notFree', message: 'The listing shows a price' };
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
