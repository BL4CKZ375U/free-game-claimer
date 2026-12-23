// Steam: add a 100%-off ("free to keep") package to the account.
FGC.run(async (task) => {
  const { waitFor, text, sleep, click } = FGC;
  if (window !== window.top) return null;
  if (/^\/login/.test(location.pathname)) return { status: 'notLoggedIn' };
  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };
  const pageFetch = FGC.pageFetch;

  // Age check: answer it with an adult birth date; the page reloads and this runs again.
  if (/^\/agecheck\//.test(location.pathname) || document.querySelector('#view_product_page_btn')) {
    if (sessionStorage.getItem('fgcAgeCheck') === location.pathname) {
      return { status: 'needsAttention', message: 'Steam age check could not be answered' };
    }
    sessionStorage.setItem('fgcAgeCheck', location.pathname);
    const year = Math.floor(Date.UTC(1990, 0, 1) / 1000);
    for (const c of [`birthtime=${year}`, 'lastagecheckage=1-0-1990', 'wants_mature_content=1']) {
      document.cookie = `${c}; path=/; max-age=31536000; secure; samesite=lax`;
    }
    const pick = (id, value) => {
      const s = document.getElementById(id);
      if (s instanceof HTMLSelectElement) {
        s.value = value ?? s.options[0]?.value;
        s.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
    pick('ageDay', '1');
    pick('ageMonth', 'January');
    pick('ageYear', '1990');
    const btn = document.querySelector('#view_product_page_btn');
    if (btn) click(btn);
    await sleep(3000);
    location.href = location.href.replace('/agecheck/', '/');
    return null;
  }

  await waitFor(() => document.querySelector('#global_actions'), { timeout: 20000 });
  const actions = document.querySelector('#global_actions');
  if (actions && !actions.querySelector('#account_pulldown')) return { status: 'notLoggedIn' };

  const appid = Number(task.item?.appid || location.pathname.match(/\/app\/(\d+)/)?.[1]);
  const isOwned = async () => {
    if (document.querySelector('.game_area_already_owned')) return true;
    try {
      const data = await (await pageFetch(`/dynamicstore/userdata/?t=${Date.now()}`, { credentials: 'include' })).json();
      if ((data.rgOwnedApps || []).includes(appid)) return true;
    } catch {}
    return false;
  };
  if (await isOwned()) return { status: 'owned' };

  // Steam's free-license forms: form[name="add_to_cart_<subid>"] posting to /freelicense/.
  // Only those are sent, never a paid package's cart form.
  const forms = [.../** @type {NodeListOf<HTMLFormElement>} */ (document.querySelectorAll('form[name^="add_to_cart_"]'))].filter((f) => {
    try {
      const u = new URL(f.getAttribute('action') || '', location.href);
      return u.origin === location.origin && /^\/(freelicense|checkout\/addfreelicense)/.test(u.pathname);
    } catch {
      return false;
    }
  });

  // Fallback: a -100% purchase block whose button calls AddFreeLicense(<subid>).
  const subids = new Set();
  for (const block of document.querySelectorAll('.game_area_purchase_game')) {
    const pct = text(block.querySelector('.discount_pct'));
    if (!/-100%/.test(pct) && !/free to keep/i.test(text(block))) continue;
    for (const el of block.querySelectorAll('a[href], [onclick]')) {
      const m = `${el.getAttribute('href') || ''} ${el.getAttribute('onclick') || ''}`.match(/AddFreeLicense\(\s*(\d+)/i);
      if (m) subids.add(m[1]);
    }
  }

  if (!forms.length && !subids.size) {
    return { status: 'unavailable', message: 'No free-to-keep offer on the page (it may have ended)' };
  }

  const sessionid =
    document.cookie.match(/(?:^|;\s*)sessionid=([^;]+)/)?.[1] ||
    [...document.scripts].map((x) => x.textContent.match(/g_sessionID\s*=\s*"([^"]+)"/)?.[1]).find(Boolean);

  const post = async (url, body) => {
    try {
      const r = await pageFetch(url, { method: 'POST', credentials: 'include', body, signal: AbortSignal.timeout(30000) });
      if (r.redirected && /\/login/.test(new URL(r.url).pathname)) return 'signedOut';
      if (!r.ok) return 'failed';
      // Steam answers a refused licence with its own error page ("Something went wrong",
      // "There was a problem adding this product…"). Parsed off-screen, never shown.
      const html = await r.text().catch(() => '');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      // Live page: <h2>Oops, sorry!</h2> + "An error was encountered while processing your
      // request: There was a problem adding this product to your Steam account."
      const parts = [...doc.querySelectorAll('#error_box, .error, .error_ctn, h2, h3')].map(text).filter(Boolean);
      // A rate limit is temporary: an ordinary failure, retried on a later check.
      if (parts.some((t) => /too many|rate limit|try (your request )?again later|please wait/i.test(t))) {
        const busy = parts.filter((t) => /too many|rate limit|again later|please wait/i.test(t)).sort((a, b) => a.length - b.length)[0] || '';
        steamBusy = busy.replace(/^an error was encountered while processing your request:\s*/i, '').slice(0, 160);
        return 'failed';
      }
      const refused = /oops, sorry|something went wrong|problem adding|error was encountered|an error (has )?occurred|unable to add/i;
      if (parts.some((t) => refused.test(t))) {
        const why = parts.find((t) => /problem adding|unable to add|not available/i.test(t)) || parts.find((t) => refused.test(t));
        steamError = why.replace(/^an error was encountered while processing your request:\s*/i, '').slice(0, 160);
        return 'refused';
      }
      return 'sent';
    } catch {
      return 'failed';
    }
  };
  let steamError = '';
  let steamBusy = '';

  for (const form of forms) {
    FGC.log(`adding the free license (${form.getAttribute('name')})`);
    const body = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (typeof v === 'string') body.append(k, v);
    if (!body.get('sessionid') && sessionid) body.set('sessionid', sessionid);
    const r = await post(new URL(form.getAttribute('action'), location.href).href, body);
    if (r === 'signedOut') return { status: 'notLoggedIn' };
    if (r === 'refused') continue;
    if (await waitFor(isOwned, { timeout: 15000, interval: 2500 })) return { status: 'claimed' };
  }

  if (sessionid) {
    for (const subid of subids) {
      FGC.log(`adding free license ${subid}`);
      const r = await post(`/freelicense/addfreelicense/${subid}`, new URLSearchParams({ ajax: 'true', sessionid }));
      if (r === 'signedOut') return { status: 'notLoggedIn' };
      if (r === 'refused') continue;
      if (await waitFor(isOwned, { timeout: 15000, interval: 2500 })) return { status: 'claimed' };
    }
  }
  // Steam itself refused (the same happens when adding it by hand): don't retry it.
  if (steamError) return { status: 'unavailable', message: `Steam refused the licence: ${steamError}` };
  if (steamBusy) return { status: 'error', message: `Steam is limiting requests, will retry later: ${steamBusy}` };
  return { status: 'error', message: 'Steam did not add the game to your library' };
});
