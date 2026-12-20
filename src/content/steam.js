// Steam: add a 100%-off ("free to keep") package to the account.
FGC.run(async (task) => {
  const { waitFor, text, sleep, click, byText } = FGC;

  if (/^\/login/.test(location.pathname)) return { status: 'notLoggedIn' };
  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };

  // Age check: fill a birth date and continue; the page reloads and the script runs again.
  if (/\/agecheck\//.test(location.pathname) || document.querySelector('#ageYear')) {
    const year = document.querySelector('#ageYear');
    if (year) {
      year.value = '1990';
      year.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const btn =
      document.querySelector('#view_product_page_btn') || byText('a, button', /view page/i)[0];
    if (btn) {
      click(btn);
      return null;
    }
    return { status: 'error', message: 'Stuck on the age check page' };
  }

  await waitFor(() => document.querySelector('#global_header, .responsive_header'), { timeout: 20000 });
  const loggedIn = !!document.querySelector(
    '#account_pulldown, #global_actions .user_avatar, #global_actions .playerAvatar'
  );
  if (!loggedIn) return { status: 'notLoggedIn' };

  const appid = Number(task.item?.appid || location.pathname.match(/\/app\/(\d+)/)?.[1]);
  const isOwned = async () => {
    if (document.querySelector('.game_area_already_owned')) return true;
    try {
      const r = await fetch(`/dynamicstore/userdata/?t=${Date.now()}`, { credentials: 'include' });
      const data = await r.json();
      if ((data.rgOwnedApps || []).includes(appid)) return true;
    } catch {}
    try {
      const html = await (await fetch(`/app/${appid}/?t=${Date.now()}`, { credentials: 'include' })).text();
      return /game_area_already_owned/.test(html);
    } catch {}
    return false;
  };

  if (await isOwned()) return { status: 'owned' };

  // Find the package id(s) of the free-to-keep offer.
  const subids = new Set();
  const blocks = document.querySelectorAll('.game_area_purchase_game');
  for (const block of blocks) {
    const t = text(block);
    const pct = text(block.querySelector('.discount_pct'));
    const free = /-100%/.test(pct) || /free to keep|free for a limited time/i.test(t);
    if (!free) continue;
    const input = block.querySelector('input[name="subid"]');
    if (input?.value) subids.add(input.value);
    for (const el of block.querySelectorAll('a[href], [onclick], form[action]')) {
      const s = `${el.getAttribute('href') || ''} ${el.getAttribute('onclick') || ''} ${el.getAttribute('action') || ''}`;
      const m = s.match(/(?:AddFreeLicense|addToCart|addfreelicense\/)\(?\s*'?(\d+)/i);
      if (m) subids.add(m[1]);
    }
  }
  if (!subids.size) {
    const html = document.documentElement.innerHTML;
    for (const m of html.matchAll(/AddFreeLicense\(\s*(\d+)/g)) subids.add(m[1]);
  }
  if (!subids.size) {
    return { status: 'unavailable', message: 'No free-to-keep offer found on the page (may have ended)' };
  }

  const sessionid =
    document.cookie.match(/(?:^|;\s*)sessionid=([^;]+)/)?.[1] ||
    document.documentElement.innerHTML.match(/g_sessionID\s*=\s*"([^"]+)"/)?.[1];
  if (!sessionid) return { status: 'notLoggedIn' };

  for (const subid of subids) {
    FGC.log(`adding free license ${subid}`);
    const attempts = [
      [`/freelicense/addfreelicense/${subid}`, { ajax: 'true', sessionid }],
      [`/checkout/addfreelicense/${subid}`, { ajax: 'true', sessionid }],
      ['/checkout/addfreelicense', { action: 'add_to_cart', sessionid, subid }],
    ];
    for (const [path, params] of attempts) {
      try {
        await fetch(path, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body: new URLSearchParams(params),
        });
      } catch {}
      await sleep(1500);
      if (await isOwned()) return { status: 'claimed' };
    }
  }

  return { status: 'error', message: 'Steam did not add the game to your library' };
});
