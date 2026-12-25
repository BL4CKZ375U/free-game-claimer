// End-to-end checks against mocked store sites: no real store is contacted.
// Usage: node tests/e2e.cjs <scenario>   |   node tests/e2e.cjs --list
// Normally run through `npm test` (tests/run.cjs), after `npm run build`.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { WORK, testBuild, launchOptions } = require('./helpers.cjs');

const scenario = process.argv[2];

const html = (body) => ({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><head><title>t</title></head><body>${body}</body></html>` });
const now = Date.now();
const iso = (d) => new Date(now + d * 864e5).toISOString();

const scenarios = {
  steam: {
    stores: ['steam'],
    async routes(ctx, st) {
      st.owned = false;
      await ctx.addCookies([{ name: 'sessionid', value: 'abc123', domain: 'store.steampowered.com', path: '/' }]);
      await ctx.route(/steampowered\.com/, async (route) => {
        const req = route.request(); const u = new URL(req.url()); st.hits.push(`${req.method()} ${u.host}${u.pathname}`);
        if (u.pathname.startsWith('/search/results')) {
          return route.fulfill({ json: { success: 1, results_html:
            `<a href="https://store.steampowered.com/app/1234/Pixel_Orchard/?snr=1" data-ds-appid="1234" data-ds-tagids="[1,2]" data-ds-descids="[]" class="search_result_row"><div class="search_price_discount_combined" data-price-final="0"></div><img src="https://x/cap.jpg"><span class="title">Pixel Orchard</span></a>` +
            `<a href="https://store.steampowered.com/app/999/Paid_Thing/" data-ds-appid="999" class="search_result_row"><div data-price-final="1999"></div><span class="title">Paid Thing</span></a>` } });
        }
        if (u.pathname.startsWith('/api/appdetails')) return route.fulfill({ json: { 1234: { success: true, data: { type: 'game', header_image: '', short_description: 'Cozy farming &amp; puzzles.' } } } });
        if (u.pathname.startsWith('/appreviews')) return route.fulfill({ json: { query_summary: { total_reviews: 500, total_positive: 450 } } });
        if (u.pathname.startsWith('/dynamicstore/userdata')) return route.fulfill({ json: { rgOwnedApps: st.owned ? [1234] : [] } });
        if (u.pathname.startsWith('/freelicense/addfreelicense/4242') && req.method() === 'POST') {
          if (st.steamReply === 'busy') return route.fulfill(html(`<div class="page_content"><h2 class="pageheader">Oops, sorry!</h2></div><div id="error_box"><h3>An error was encountered while processing your request:</h3><span class="error">You have made too many requests. Please wait and try your request again later.</span></div>`));
          if (st.steamReply === 'refused') return route.fulfill(html(`<div class="page_content"><h2 class="pageheader">Oops, sorry!</h2></div><div id="error_box"><h3>An error was encountered while processing your request:</h3><span class="error">There was a problem adding this product to your Steam account.</span></div>`));
          if (/sessionid=abc123/.test(req.postData() || '')) st.owned = true;
          return route.fulfill({ json: [] });
        }
        if (u.pathname.startsWith('/app/1234')) {
          return route.fulfill(html(`<div id="FGC" data-x="clobber"></div><div id="global_header"><div id="global_actions"><div id="account_pulldown">player</div></div></div>
            ${st.owned ? '<div class="game_area_already_owned">In library</div>' : ''}
            <div class="game_area_purchase_game"><h1>Get Pixel Orchard</h1><div class="discount_pct">-100%</div>
            <form name="add_to_cart_4242" action="https://store.steampowered.com/freelicense/addfreelicense/4242" method="POST">
              <input type="hidden" name="sessionid" value="abc123"></form>
            <a class="btn_green" href="javascript:addToCart(4242);">Add to Account</a></div>`));
        }
        return route.fulfill({ status: 404, body: '' });
      });
    },
    expect: (s) => s.claimed['steam:1234']?.how === 'claimed' && s.claimed['steam:1234'].verified === true && !(s.games.steam || []).some((g) => g.title === 'Paid Thing'),
  },



  // Steam refuses the licence with its real "Oops, sorry!" page: unavailable, not retried.
  steamrefused: {
    stores: ['steam'],
    async routes(ctx, st) { await scenarios.steam.routes(ctx, st); st.steamReply = 'refused'; },
    expect: (s) => s.attempts['steam:1234']?.status === 'unavailable' && /problem adding this product/.test(s.attempts['steam:1234']?.message),
  },

  // itch.io: a paid game at 100% off, through the creator's own pages.
  itch: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st); },
    expect: (s, st) =>
      s.claimed['itch:101']?.how === 'claimed' && s.claimed['itch:101'].verified === true && st.claims === 1 && !st.paid &&
      s.games.itch.length === 1 && s.games.itch[0].endDate?.startsWith(st.end.slice(0, 10)) && !st.leaked,
  },
  // Already in the library: seen on the game page, nothing is claimed.
  itchowned: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st, { owned: true }); },
    expect: (s, st) => s.claimed['itch:101']?.how === 'owned' && !st.claims && !st.paid,
  },
  // The sale ended after the list was read: the page shows a price, and nothing is clicked.
  itchpaid: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st, { price: 499 }); },
    expect: (s, st) => !s.claimed['itch:101'] && s.attempts['itch:101']?.status === 'notFree' && !st.claims && !st.paid && !st.downloads,
  },
  // "Not free" was about the old sale: the same game in a later sale is claimed.
  itchnewsale: {
    stores: ['itch'],
    async routes(ctx, st) { st.o = { price: 499 }; await itchRoutes(ctx, st, st.o); },
    async after(page, sw, st, waitIdle) {
      st.first = (await sw.evaluate(() => chrome.storage.local.get('attempts'))).attempts['itch:101'];
      const again = async () => {
        await page.evaluate(() => chrome.runtime.sendMessage({ type: 'fgc:runNow' }));
        await new Promise((r) => setTimeout(r, 500));
        await waitIdle();
      };
      await again();
      st.sameSale = st.hits.filter((h) => h.endsWith('/lantern-bay')).length;
      Object.assign(st.o, { sale: 9002, price: 0 });
      await again();
    },
    expect: (s, st) => st.first?.status === 'notFree' && st.first.saleId === '9001' && st.sameSale === 1 && s.claimed['itch:101']?.how === 'claimed',
  },
  // A page that isn't the game's (too many requests, an outage) is tried again later.
  itchbroken: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st, { broken: true }); },
    expect: (s, st) => s.attempts['itch:101']?.status === 'error' && s.attempts['itch:101'].count === 1 && !st.claims,
  },
  // GamerPower lists the same itch.io game: shown once.
  itchtwice: {
    stores: ['itch', 'other'],
    async routes(ctx, st) {
      await itchRoutes(ctx, st);
      const g = (id, title) => ({ id, title, platforms: 'PC, Itch.io', status: 'Active', end_date: 'N/A', open_giveaway_url: `https://www.gamerpower.com/open/${id}` });
      await ctx.route(/gamerpower\.com/, (r) => r.fulfill({ json: [g(1, 'Lantern Bay (itch.io) Giveaway'), g(2, 'Paper Moon (itch.io) Giveaway')] }));
    },
    expect: (s) => s.claimed['itch:101'] && s.games.other.map((x) => x.title).join() === 'Paper Moon',
  },
  // Free on the game page, but the price box says otherwise: the box wins.
  itchpaidbox: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st, { box: '$4.99' }); },
    expect: (s, st) => !s.claimed['itch:101'] && s.attempts['itch:101']?.status === 'notFree' && !st.claims && !st.paid && !st.downloads,
  },
  // Signed out, itch.io's button would create an account: it's never pressed.
  itchloggedout: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st, { loggedOut: true }); },
    expect: (s, st) => !s.claimed['itch:101'] && s.storeStatus.itch?.status === 'notLoggedIn' && !st.claims && !st.paid,
  },
  // A sale for downloads only has no claim box.
  itchdownloadonly: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st, { downloadOnly: true }); },
    expect: (s, st) => !s.claimed['itch:101'] && s.attempts['itch:101']?.status === 'unavailable' && /download only/.test(s.attempts['itch:101'].message) && !st.claims,
  },
  // The claim is sent, but the box stays: not counted as claimed.
  itchnotconfirmed: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st, { refuse: true }); },
    expect: (s, st) => !s.claimed['itch:101'] && s.attempts['itch:101']?.status === 'error' && st.claims === 1 && !st.paid,
  },
  // The box is gone, but without itch.io's notice (as on an error page): not counted either.
  itchnonotice: {
    stores: ['itch'],
    async routes(ctx, st) { await itchRoutes(ctx, st, { noNotice: true }); },
    expect: (s, st) => !s.claimed['itch:101'] && /did not confirm/.test(s.attempts['itch:101']?.message) && st.claims === 1,
  },
  // Epic's block after many claims: one try, then no automatic claims for a day.
  epiclimit: {
    stores: ['epic'],
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, limit: true }); },
    async after(page, sw, st, waitIdle) {
      st.tries = () => st.hits.filter((h) => h.endsWith('/p/hollow-lantern')).length;
      st.first = st.tries();
      await page.evaluate(() => chrome.runtime.sendMessage({ type: 'fgc:runNow' }));
      await new Promise((r) => setTimeout(r, 500));
      await waitIdle();
      st.second = st.tries();
      st.saved = await sw.evaluate(() => chrome.storage.local.get(null));
      st.limitOver = true; // "Claim now" works meanwhile, and a claim ends the pause
      await page.evaluate(() => chrome.runtime.sendMessage({ type: 'fgc:claim', key: 'epic:hollow-lantern' }));
      await new Promise((r) => setTimeout(r, 500));
      await waitIdle();
    },
    expect: (s, st) =>
      !Object.keys(st.saved.claimed || {}).length && st.saved.attempts['epic:hollow-lantern']?.status === 'limited' && st.saved.attempts['epic:hollow-lantern'].count === 1 &&
      st.saved.epicLimitUntil > Date.now() + 23 * 3_600_000 && st.first === 3 && st.second === 3 && // one try and two looks at the library, then nothing
      s.claimed['epic:hollow-lantern']?.how === 'claimed' && s.epicLimitUntil === undefined,
  },
  // Epic says "no more free games" although the order went through: claimed, and no pause.
  epiclimitfalse: {
    stores: ['epic'],
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, limitLate: true }); },
    expect: (s) => s.claimed['epic:hollow-lantern']?.how === 'claimed' && s.claimed['epic:hollow-lantern'].verified === true && s.epicLimitUntil === undefined && !s.attempts['epic:hollow-lantern'],
  },
  // IndieGala's daily wheel: one spin, confirmed by the reloaded page, never in the claim history.
  // A second check on the same day doesn't open it again.
  wheel: {
    stores: ['indiegala'],
    settings: { autoClaim: false, indiegalaWheel: true },
    async routes(ctx, st) { await wheelRoutes(ctx, st); },
    async after(page, sw, st, waitIdle) {
      await sw.evaluate(() => chrome.storage.local.get('wheel')).then((s) => { st.first = s.wheel; });
      await page.evaluate(() => chrome.runtime.sendMessage({ type: 'fgc:runNow' }));
      await new Promise((r) => setTimeout(r, 500));
      await waitIdle();
    },
    expect: (s, st) =>
      st.spins === 1 && s.wheel?.status === 'claimed' && s.wheel.at === st.first.at && s.log.some((l) => /wheel spun: 10 GalaSilver/.test(l.text || l.message || l.msg || JSON.stringify(l))) &&
      !Object.keys(s.claimed || {}).length,
  },
  // Off by default, also with the store on.
  wheeloff: {
    stores: ['indiegala'],
    settings: { autoClaim: false },
    async routes(ctx, st) { await wheelRoutes(ctx, st); },
    expect: (s, st) => !st.spins && !s.wheel && !st.hits.some((h) => h.includes('/showcase')),
  },
  wheelused: {
    stores: ['indiegala'],
    settings: { autoClaim: false, indiegalaWheel: true },
    async routes(ctx, st) { st.used = true; await wheelRoutes(ctx, st); },
    expect: (s, st) => !st.spins && s.wheel?.status === 'owned',
  },
  // IndieGala says "Congrats!" although the spin failed: not believed, and not spun twice.
  wheelfailed: {
    stores: ['indiegala'],
    settings: { autoClaim: false, indiegalaWheel: true },
    async routes(ctx, st) { st.refuse = true; await wheelRoutes(ctx, st); },
    expect: (s, st) => st.spins === 1 && s.wheel?.status === 'error',
  },
  wheelloggedout: {
    stores: ['indiegala'],
    settings: { autoClaim: false, indiegalaWheel: true },
    async routes(ctx, st) { st.loggedOut = true; await wheelRoutes(ctx, st); },
    // A slow page looks the same: the store itself isn't marked as logged out.
    expect: (s, st) => !st.spins && s.wheel?.status === 'notLoggedIn' && s.storeStatus.indiegala?.status === 'ok',
  },
  // STOVE: the $0 order in the window on the game's page, then the page says "In Library".
  stove: {
    stores: ['stove'],
    async routes(ctx, st) { await stoveRoutes(ctx, st); },
    expect: (s, st) =>
      s.claimed['stove:900001']?.how === 'claimed' && s.claimed['stove:900001'].verified === true && st.orders === 1 && st.nation === 'US' && !st.leaked && !st.cart,
  },
  stoveowned: {
    stores: ['stove'],
    async routes(ctx, st) { await stoveRoutes(ctx, st, { owned: true }); },
    expect: (s, st) => s.claimed['stove:900001']?.how === 'owned' && !st.orders,
  },
  stoveloggedout: {
    stores: ['stove'],
    async routes(ctx, st) { await stoveRoutes(ctx, st, { loggedOut: true }); },
    expect: (s, st) => s.storeStatus.stove?.status === 'notLoggedIn' && !Object.keys(s.claimed || {}).length && !st.orders,
  },
  // The page says free, the final amount doesn't: never ordered. (The struck-through price is no reason to stop.)
  stovepaid: {
    stores: ['stove'],
    async routes(ctx, st) { await stoveRoutes(ctx, st, { total: '$4.99', button: 'Purchase $4.99' }); },
    expect: (s, st) => s.attempts['stove:900001']?.status === 'notFree' && !st.orders,
  },
  // The two amounts disagree: stop.
  stovemixed: {
    stores: ['stove'],
    async routes(ctx, st) { await stoveRoutes(ctx, st, { total: '$0.00', button: 'Purchase ₩5,500' }); },
    expect: (s, st) => s.attempts['stove:900001']?.status === 'notFree' && !st.orders,
  },
  stoveothergame: {
    stores: ['stove'],
    async routes(ctx, st) { await stoveRoutes(ctx, st, { inOrder: 'Another Game' }); },
    expect: (s, st) => /something else/.test(s.attempts['stove:900001']?.message) && !st.orders,
  },
  // The option is off: the extension opens the order and waits; the user presses the button.
  stoveterms: {
    stores: ['stove'],
    settings: { stoveAcceptTerms: false },
    async routes(ctx, st) { await stoveRoutes(ctx, st, { userPresses: 9000 }); },
    expect: (s, st) => s.claimed['stove:900001']?.how === 'claimed' && st.orders === 1 && st.pressedBy === 'user' && s.log.some((l) => /agree to its order notes/.test(l.msg)),
  },
  // Two boxes: the terms are ticked, the one about personal data is left to the user.
  stoveconsent: {
    stores: ['stove'],
    async routes(ctx, st) { await stoveRoutes(ctx, st, { consent: true, userPresses: 9000 }); },
    expect: (s, st) => s.claimed['stove:900001']?.how === 'claimed' && st.orders === 1 && st.pressedBy === 'user' && st.boxes === 'true,false',
  },
  // The order never reaches the library: an error, tried again later, and ordered only once.
  stovenotconfirmed: {
    stores: ['stove'],
    async routes(ctx, st) { await stoveRoutes(ctx, st, { lost: true }); },
    expect: (s, st) => !s.claimed['stove:900001'] && /did not confirm/.test(s.attempts['stove:900001']?.message) && st.orders === 1,
  },
  // Steam's rate limit: an ordinary failure, retried later.
  steambusy: {
    stores: ['steam'],
    async routes(ctx, st) { await scenarios.steam.routes(ctx, st); st.steamReply = 'busy'; },
    expect: (s) => s.attempts['steam:1234']?.status === 'error' && /limiting requests/.test(s.attempts['steam:1234']?.message),
  },

  epic: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false }); },
    async after(page, sw, st) { st.notes = Object.keys(await sw.evaluate(() => chrome.notifications.getAll())); },
    expect: (s, st) =>
      s.claimed['epic:hollow-lantern']?.how === 'claimed' && s.claimed['epic:hollow-lantern'].verified === true && st.notes.includes('fgc-claimed') &&
      s.games.epic.some((g) => g.title === 'Mystery game' && g.status === 'upcoming') && Object.keys(s.claimed).length === 1,
  },

  // Epic in Japanese (signed-in accounts get the account's language).
  epicja: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, ja: true }); },
    expect: (s) => s.claimed['epic:hollow-lantern']?.how === 'claimed',
  },
  epicjapaid: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: true, ja: true }); },
    expect: (s) => !s.claimed?.['epic:hollow-lantern'] && s.attempts['epic:hollow-lantern']?.status === 'notFree' && /¥2,050/.test(s.attempts['epic:hollow-lantern']?.message || ''),
  },

  // Epic says "Thanks for your order", but the game never shows in the library: not claimed, retried later.
  epicunconfirmed: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, neverOwned: true }); },
    expect: (s) => !s.claimed?.['epic:hollow-lantern'] && s.attempts['epic:hollow-lantern']?.status === 'unconfirmed' && s.attempts['epic:hollow-lantern'].count === 1,
  },

  epicpaid: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: true }); },
    expect: (s) => !s.claimed['epic:hollow-lantern'] && s.attempts['epic:hollow-lantern']?.status === 'notFree',
  },

  // Default install: automatic claiming is off. The check only lists, and asks; "Turn on" claims.
  askauto: {
    stores: ['epic'],
    newDefaults: true,
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false }); },
    async after(page, sw, st, waitIdle) {
      await waitIdle();
      const s1 = await sw.evaluate(() => chrome.storage.local.get(null));
      st.before = { pending: s1.autoClaimAsk?.pending?.count, claimed: Object.keys(s1.claimed || {}).length, autoClaim: s1.settings.autoClaim };
      await page.reload();
      st.card = await page.getByRole('region', { name: 'Claim free games automatically?' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
      await page.getByRole('button', { name: 'Turn on and claim now' }).click();
      await waitIdle();
    },
    expect: (s, st) =>
      st.before.pending === 1 && st.before.claimed === 0 && st.before.autoClaim === false && st.card &&
      s.settings.autoClaim === true && !s.autoClaimAsk.pending && s.claimed['epic:hollow-lantern']?.how === 'claimed',
  },

  // "Don't ask again": no card after later checks either.
  asknever: {
    stores: ['epic'],
    newDefaults: true,
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false }); },
    async after(page, sw, st, waitIdle) {
      await waitIdle();
      await page.reload();
      await page.getByRole('button', { name: "Don't ask again" }).click();
      st.note = await page.getByRole('status').textContent();
      await page.click('#runBtn');
      await waitIdle();
      await page.reload();
      await page.locator('#gameSections .group').first().waitFor({ timeout: 10000 }); // the popup has rendered
      await page.waitForTimeout(500);
      st.cardAfter = await page.getByRole('region', { name: 'Claim free games automatically?' }).count();
    },
    expect: (s, st) =>
      s.autoClaimAsk.never === true && !s.autoClaimAsk.pending && st.cardAfter === 0 && /won't ask again/.test(st.note) &&
      s.settings.autoClaim === false && !s.claimed?.['epic:hollow-lantern'],
  },

  gog: {
    stores: ['gog'],
    async routes(ctx, st) {
      st.claimed = false;
      const state = {
        'https://www.gog.com/v1/pages/home?locale=en': { body: { sections: [{ sectionType: 'GIVEAWAY_SECTION', sectionId: 'g1' }] } },
        'https://www.gog.com/v1/pages/home/sections/g1?locale=en': { body: { properties: { endDate: iso(3), product: { id: 777, slug: 'quiet_harbor', title: 'Quiet Harbor', coverHorizontal: '' } } } },
      };
      await ctx.route(/gog\.com/, async (route) => {
        const req = route.request(); const u = new URL(req.url()); st.hits.push(`${req.method()} ${u.host}${u.pathname}`);
        if (u.host === 'catalog.gog.com') return route.fulfill({ json: { products: [] } });
        if (u.pathname === '/en/' || u.pathname === '/en') return route.fulfill(html(`<script id="gogcom-store-state" type="application/json">${JSON.stringify(state)}</script>`));
        if (u.pathname === '/giveaway/status') return st.noStatus && st.claimed ? route.fulfill({ status: 404, json: {} }) : route.fulfill({ json: { isClaimed: st.claimed } });
        if (u.pathname === '/giveaway/claim') { st.claimed = true; return route.fulfill({ json: {} }); }
        if (u.pathname.startsWith('/user/data/games')) return route.fulfill({ json: { owned: st.claimed ? [777] : [] } });
        if (u.pathname.startsWith('/en/game/quiet_harbor')) return route.fulfill(html('<h1>Quiet Harbor</h1>'));
        return route.fulfill({ status: 404, body: '' });
      });
    },
    expect: (s) => s.claimed['gog:giveaway:quiet_harbor']?.how === 'claimed' && s.claimed['gog:giveaway:quiet_harbor'].verified === true,
  },
  // GOG's giveaway status can't be read after the claim (404, as when the giveaway just ended): the claim stands, marked unchecked.
  gognostatus: {
    stores: ['gog'],
    async routes(ctx, st) { await scenarios.gog.routes(ctx, st); st.noStatus = true; },
    expect: (s) => s.claimed['gog:giveaway:quiet_harbor']?.how === 'claimed' && s.claimed['gog:giveaway:quiet_harbor'].verified === false,
  },


  indiegala: {
    stores: ['indiegala'],
    async routes(ctx, st) {
      const uuid = '0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b';
      await ctx.route(/indiegala\.com/, async (route) => {
        const req = route.request(); const u = new URL(req.url()); st.hits.push(`${req.method()} ${u.host}${u.pathname}`);
        if (u.pathname === '/') {
          return route.fulfill(html(`<div class="products-col"><div class="products-col-inner">
            <a class="fit-click" href="/lantern-keeper"></a>
            <img data-img-src="https://www.indiegalacdn.com/imgs/devs/freebies/products/${uuid}/prodmain.jpg">
            <div class="product-title">Lantern Keeper</div></div></div>`));
        }
        if (u.pathname === '/lantern-keeper') {
          if (st.loggedOut) return route.fulfill(html(`<script>const userIsLogged = false</script><div class="header-top-user"><div class="header-top-notlogged"><a href="/login">Login</a></div></div><h1>Lantern Keeper</h1><a class="developer-product-download-button-login" href="#">ADD TO LIBRARY</a>`));
          if (st.mixed) return route.fulfill(html(`<script>const userIsLogged = true</script><div class="header-top-user"><a class="header-top-logged">me</a></div>
            <input type="hidden" name="csrfmiddlewaretoken" value="tok123"><h1>Lantern Keeper</h1><a class="developer-product-download-button-login" href="#">ADD TO LIBRARY</a>`));
          return route.fulfill(html(`<div class="header-top-user"><a class="header-top-logged">me</a></div>
            <input type="hidden" name="csrfmiddlewaretoken" value="tok123"><h1>Lantern Keeper</h1>`));
        }
        if (u.pathname === `/developers/ajax/add-to-library/${uuid}/lantern-keeper/freebies` && req.method() === 'POST') {
          st.csrf = req.headers()['x-csrftoken'];
          return route.fulfill({ json: { status: 'ok' } });
        }
        return route.fulfill({ status: 404, body: '' });
      });
    },
    expect: (s, st) => s.claimed['indiegala:lantern-keeper']?.how === 'claimed' && st.csrf === 'tok123',
  },

  // Same, but the user clicks while a check is still running (Fab after IndieGala): queued.
  reloginbusy: {
    stores: ['indiegala', 'fab'],
    settings: { autoClaim: true },
    async routes(ctx, st) { await scenarios.indiegala.routes(ctx, st); await fabRoutes(ctx, st, { paid: false }); st.loggedOut = true; },
    maxWait: 1,
    async after(page, sw, st, waitIdle) {
      const t0 = Date.now();
      while (Date.now() - t0 < 60000) {
        const { log = [] } = await sw.evaluate(() => chrome.storage.local.get('log'));
        if (log.some((l) => /\[indiegala\] not logged in/.test(l.msg))) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      st.loggedOut = false;
      st.reply = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'fgc:loggedIn', store: 'indiegala' }));
      await waitIdle();
    },
    expect: (s, st) => st.reply?.queued === true && s.claimed['indiegala:lantern-keeper']?.how === 'claimed' && s.claimed[`fab:${FAB_ID}`]?.how === 'claimed',
  },

  // Not logged in first; the user logs in and clicks "I've logged in, continue" (idle case).
  relogin: {
    stores: ['indiegala'],
    settings: { autoClaim: true },
    async routes(ctx, st) { st.loggedOut = true; await scenarios.indiegala.routes(ctx, st); st.loggedOut = true; },
    async after(page, sw, st, waitIdle) {
      const s1 = await sw.evaluate(() => chrome.storage.local.get(null));
      st.firstStatus = s1.storeStatus.indiegala?.status;
      st.loggedOut = false; // the user logs in on the site
      await page.reload();
      const btn = page.getByRole('button', { name: "I've logged in, continue" });
      st.buttonShown = await btn.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
      const h = await btn.elementHandle();
      await h.click();
      await new Promise((r) => setTimeout(r, 300));
      st.buttonText = await h.textContent().catch(() => '(re-rendered)');
      await waitIdle();
    },
    expect: (s, st) => st.firstStatus === 'notLoggedIn' && st.buttonShown && s.claimed['indiegala:lantern-keeper']?.how === 'claimed',
  },

  fab: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false }); },
    expect: (s, st) => s.claimed[`fab:${FAB_ID}`]?.how === 'claimed' && st.clicked,
  },

  fabeula: {
    stores: ['fab'],
    settings: { fabAcceptEula: true },
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, eula: true }); },
    expect: (s, st) => s.claimed[`fab:${FAB_ID}`]?.how === 'claimed' && st.eula && st.clicked,
  },

  fabeula2: {
    stores: ['fab'],
    settings: { fabAcceptEula: true },
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, eula: 'fabkit' }); },
    expect: (s, st) => s.claimed[`fab:${FAB_ID}`]?.how === 'claimed' && st.eula && st.clicked && !st.news,
  },

  fabeulaoff: {
    stores: ['fab'],
    maxWait: 30000,
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, eula: true }); },
    async probe(ctx, st) {
      const p = ctx.pages().find((x) => x.url().includes('/listings/'));
      st.boxTicked = p ? await p.evaluate(() => document.getElementById('req')?.checked) : 'no tab';
      st.title = p ? await p.title() : '';
    },
    expect: (s, st) => !st.eula && st.boxTicked === false && /^⚠/.test(st.title) && s.log.some((l) => /asks you to accept/.test(l.msg)),
  },

  fabepichost: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, eula: 'epichost' }); },
    expect: (s, st) => s.claimed[`fab:${FAB_ID}`]?.how === 'claimed' && st.clicked,
  },

  fabowneddata: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, owned: 'data' }); },
    expect: (s, st) => s.claimed[`fab:${FAB_ID}`]?.how === 'owned' && !st.clicked,
  },

  fabownedpage: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, owned: 'page' }); },
    expect: (s, st) => s.claimed[`fab:${FAB_ID}`]?.how === 'owned' && !st.clicked,
  },

  fabtwo: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, two: true }); },
    expect: (s, st) => {
      const at = s.log.filter((l) => /claimed: /.test(l.msg)).map((l) => l.at);
      st.gap = at.length === 2 ? Math.round((at[1] - at[0]) / 1000) : null;
      return s.claimed[`fab:${FAB_ID}`]?.how === 'claimed' && s.claimed[`fab:${FAB_ID2}`]?.how === 'claimed' && st.gap >= 10;
    },
  },

  closetab: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, stall: true }); },
    async during(ctx, st) {
      for (let i = 0; i < 60; i++) {
        const p = ctx.pages().find((x) => x.url().includes('/listings/'));
        if (p) { await new Promise((r) => setTimeout(r, 4000)); await p.close(); st.closed = true; return; }
        await new Promise((r) => setTimeout(r, 500));
      }
    },
    expect: (s, st) => st.closed && !s.attempts[`fab:${FAB_ID}`] && s.log.some((l) => /you closed the tab/.test(l.msg)),
  },

  epicbase: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, base: true }); },
    expect: (s) => s.attempts['epic:hollow-lantern']?.status === 'unavailable' && /base game/.test(s.attempts['epic:hollow-lantern']?.message),
  },

  // Not sold in this country: listed, but no claim tab opens and no attempt is used up.
  // The country Epic answers must not be saved anywhere.
  epicregion: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, region: { country: 'QZ', blocked: ['DE', 'QZ'] } }); },
    expect: (s, st) =>
      s.games.epic.some((g) => g.key === 'epic:hollow-lantern' && g.regionLocked === true && /region/.test(g.note)) &&
      !s.claimed?.['epic:hollow-lantern'] && !s.attempts?.['epic:hollow-lantern'] &&
      !st.hits.some((h) => h.includes('/p/hollow-lantern')) &&
      s.log.some((l) => /skipped "Hollow Lantern": not sold in your region/.test(l.msg)) && !JSON.stringify(s).includes('QZ'),
  },

  // Blocked in other countries only: claimed as usual.
  epicregionok: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, region: { country: 'QZ', blocked: ['DE', 'RU'] } }); },
    expect: (s, st) => s.claimed['epic:hollow-lantern']?.how === 'claimed' && st.hits.some((h) => h.includes('/id/api/location')) &&
      !s.log.some((l) => /region check/.test(l.msg)),
  },

  // The country lookup fails: the claim goes ahead, as before, and the log says why.
  epicregionunknown: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, region: { country: null, blocked: ['DE', 'QZ'] } }); },
    expect: (s, st) => s.claimed['epic:hollow-lantern']?.how === 'claimed' && st.hits.some((h) => h.includes('/id/api/location')) &&
      s.log.some((l) => /region check skipped: www\.epicgames\.com answered HTTP 503/.test(l.msg)),
  },

  // Cloudflare's full-page check, with a translated title, in place of the game's page. It needs
  // the user, looks finished for a moment, then reloads into the store: the claim starts again there.
  epiccloudflare: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, cloudflare: true }); },
    during: (ctx, st, sw) => watchBanner(ctx, st, sw),
    expect: (s, st) => bannerOk(s, st) && st.cfPassed === true,
  },

  // A check that comes back every time: given up after three, and the store's next game isn't tried.
  epiccheckloop: {
    stores: ['epic'],
    settings: { epicPace: false },
    maxWait: 150_000,
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, cloudflare: true, cfLoop: true }); },
    expect: (s, st) =>
      s.attempts['epic:hollow-lantern']?.status === 'needsAttention' && /keeps coming back/.test(s.attempts['epic:hollow-lantern'].message) &&
      s.log.filter((l) => /needs you: captcha/.test(l.msg)).length === 3 && !st.hits.some((h) => h.endsWith('/p/second-lantern')) &&
      s.log.some((l) => /The other stores go on/.test(l.msg)) && s.log.some((l) => /^Check finished/.test(l.msg)),
  },

  // A captcha inside Epic's checkout frame: the bar shows on the page around it, and goes away after.
  epicframecaptcha: {
    stores: ['epic'],
    settings: { epicPace: false },
    maxWait: 600_000,
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, frameCaptcha: Number(process.env.FGC_CAPTCHA_MS) || 19_000 }); },
    during: (ctx, st, sw) => watchBanner(ctx, st, sw),
    expect: (s, st) => bannerOk(s, st) && st.bannerGone === true,
  },

  // Both in one claim: the second check asks for the user again.
  epictwochecks: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, cloudflare: true, frameCaptcha: 19_000 }); },
    expect: (s) => s.claimed['epic:hollow-lantern']?.how === 'claimed' && ['needs you: captcha', 'thanks, carrying on'].every((t) => s.log.filter((l) => l.msg.includes(t)).length === 2),
  },

  fabrotation: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, pricedData: true }); },
    expect: (s, st) => s.attempts[`fab:${FAB_ID}`]?.status === 'error' && s.attempts[`fab:${FAB_ID}`]?.count === 1 && !st.clicked,
  },

  fabcaptcha: {
    stores: ['fab'],
    maxWait: 75000,
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, captcha: true }); },
    async probe(ctx, st) {
      const p = ctx.pages().find((x) => x.url().includes('/listings/'));
      st.title = p ? await p.title() : '';
    },
    expect: (s, st) => (st.clicks || 0) <= 2 && (st.clicks || 0) >= 1 && /^⚠/.test(st.title) && s.log.some((l) => /security check \(hCaptcha\)/.test(l.msg)),
  },

  fabgreyed: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: false, greyed: true }); },
    expect: (s) => /greyed out/.test(s.attempts[`fab:${FAB_ID}`]?.message || ''),
  },

  epicflip: {
    stores: ['epic'],
    settings: { epicPace: false },
    async routes(ctx, st) { await epicRoutes(ctx, st, { paid: false, flip: true }); },
    expect: (s) => s.claimed['epic:hollow-lantern']?.how === 'claimed',
  },

  igmixed: {
    stores: ['indiegala'],
    async routes(ctx, st) { await scenarios.indiegala.routes(ctx, st); st.mixed = true; },
    expect: (s, st) => s.claimed['indiegala:lantern-keeper']?.how === 'claimed',
  },

  // Store lists are looked up at the same time; claims still happen one by one.
  parallel: {
    stores: ['steam', 'gog', 'indiegala'],
    async routes(ctx, st) {
      await scenarios.steam.routes(ctx, st);
      await scenarios.gog.routes(ctx, st);
      await scenarios.indiegala.routes(ctx, st);
      st.first = {};
      // Registered last, so it runs first: note when each store is first contacted, slow
      // every answer down, then hand over to the store's own mock.
      await ctx.route(/steampowered\.com|gog\.com|indiegala\.com/, async (route) => {
        const host = new URL(route.request().url()).host.replace(/^.*?(steampowered|gog|indiegala).*$/, '$1');
        st.first[host] ??= Date.now();
        await new Promise((r) => setTimeout(r, 1500));
        return route.fallback();
      });
    },
    expect: (s, st) => {
      const t = Object.values(st.first);
      st.spread = t.length === 3 ? Math.max(...t) - Math.min(...t) : null;
      return t.length === 3 && st.spread < 1000
        && s.claimed['steam:1234']?.how === 'claimed' && s.claimed['indiegala:lantern-keeper']?.how === 'claimed'
        && Object.keys(s.claimed).some((k) => k.startsWith('gog:'));
    },
  },

  // The claim tab's first load is cancelled and the tab is left blank (what a slow
  // machine can do): the extension sends it to the store again and claims.
  blanktab: {
    stores: ['steam'],
    async routes(ctx, st) { await scenarios.steam.routes(ctx, st); },
    during(ctx, st) {
      ctx.on('response', (r) => {
        if (st.blanked || r.request().resourceType() !== 'document' || !/\/app\/1234/.test(r.url())) return;
        st.blanked = true;
        // r.frame() throws when the response comes before its frame exists: then find the tab by URL.
        let page;
        try { page = r.frame().page(); } catch {}
        (async () => {
          for (let i = 0; !page && i < 40; i++) {
            page = ctx.pages().find((p) => /\/app\/1234/.test(p.url()));
            if (!page) await new Promise((res) => setTimeout(res, 50));
          }
          if (page) await page.goto('about:blank').catch(() => {});
          else st.blanked = false;
        })();
      });
    },
    expect: (s, st) => st.blanked && s.claimed['steam:1234']?.how === 'claimed',
  },

  // Every store's list shows as soon as it's found, before that store's turn to claim.
  earlylists: {
    stores: ['steam', 'gog', 'indiegala'],
    async routes(ctx, st) {
      await scenarios.steam.routes(ctx, st);
      await scenarios.gog.routes(ctx, st);
      await scenarios.indiegala.routes(ctx, st);
    },
    async during(ctx, st, sw) {
      // At the moment Steam (first in line) starts claiming, what does the popup have?
      for (let i = 0; i < 200 && !st.snapshot; i++) {
        const { log = [], games = {} } = await sw.evaluate(() => chrome.storage.local.get(['log', 'games']));
        if (log.some((l) => /claiming "Pixel Orchard"/.test(l.msg))) {
          st.snapshot = Object.fromEntries(Object.entries(games).map(([k, v]) => [k, v.length]));
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    },
    expect: (s, st) => st.snapshot?.gog > 0 && st.snapshot?.indiegala > 0
      && s.claimed['steam:1234']?.how === 'claimed' && s.claimed['indiegala:lantern-keeper']?.how === 'claimed'
      && Object.keys(s.claimed).some((k) => k.startsWith('gog:')),
  },

  fabpaid: {
    stores: ['fab'],
    async routes(ctx, st) { await fabRoutes(ctx, st, { paid: true }); },
    expect: (s, st) => !s.claimed[`fab:${FAB_ID}`] && s.attempts[`fab:${FAB_ID}`]?.status === 'notFree' && !st.clicked,
  },
};

const FAB_ID = 'b8f645bf-b94b-4fcb-b83f-e9a1dd0b5bbe';
const FAB_ID2 = 'd998e898-995e-4287-a765-7f60df233438';
async function fabRoutes(ctx, st, { paid, eula, owned, two, stall, pricedData, captcha, greyed }) {
  st.clicked = false;
  const pre = (o) => `<script id="js-json-data-prefetched-data" type="application/json">${JSON.stringify(o)}</script>`;
  const me = { '/i/users/me': { isAnonymous: false } };
  await ctx.route(/hcaptcha\.com/, (r) => r.fulfill(html('captcha')));
  await ctx.route(/fab\.com|epicgames\.com/, async (route) => {
    const req = route.request(); const u = new URL(req.url()); st.hits.push(`${req.method()} ${u.host}${u.pathname}`);
    if (u.host === 'www.fab.com' && u.pathname === '/limited-time-free') {
      return route.fulfill(html(`${pre({ ...me, '/i/blades/free_content_blade': { tiles: [{ listing: {
        uid: FAB_ID, title: 'VLGS 2D Sidescroller Framework', thumbnails: [],
        licenses: [{ name: 'Personal', priceTier: { price: 9.99, discountedPrice: 0, discountEndDate: iso(8) } }] } },
        ...(two ? [{ listing: { uid: FAB_ID2, title: 'Frostscape', thumbnails: [],
          licenses: [{ name: 'Personal', priceTier: { price: 17.49, discountedPrice: 0, discountEndDate: iso(8) } }] } }] : [])] } })}<h1>Limited-Time Free</h1>`));
    }
    if (u.host === 'www.fab.com' && /^\/i\/listings\/[0-9a-f-]{36}\/prices-infos$/.test(u.pathname)) {
      return route.fulfill({ json: { offers: [{ price: 9.99, discountedPrice: pricedData ? 9.99 : 0 }] } });
    }
    if (u.host === 'www.fab.com' && u.pathname === `/i/users/me/listings-states/${FAB_ID}`) {
      if (owned === 'data') return route.fulfill({ json: { acquired: true, wishlisted: false } });
      return route.fulfill({ status: 404, body: '' });
    }
    if (u.host === 'www.fab.com' && u.pathname === `/listings/${FAB_ID}` && owned === 'page') {
      return route.fulfill(html(`${pre(me)}<header><button aria-label="Profile"><svg></svg></button></header><main><h1>VLGS 2D Sidescroller Framework</h1>
        <aside><div><svg></svg><span>Saved in My Library</span></div><a href="#">View in Launcher</a><a href="/library">View in My Library</a><button aria-label="Share"><svg></svg></button></aside></main>`));
    }
    if (u.host === 'www.fab.com' && /^\/listings\/[0-9a-f-]{36}$/.test(u.pathname)) {
      return route.fulfill(html(`${pre(me)}<header><button aria-label="Profile">B</button></header><main><h1>${u.pathname.includes(FAB_ID2) ? 'Frostscape' : 'VLGS 2D Sidescroller Framework'}</h1></main>
        <aside><button id="license-select" aria-haspopup="listbox">PERSONAL <s>$9.99</s> Free* -100%</button>
        <button id="buy" disabled>Buy now</button><button disabled>Add to cart</button></aside><div id="modal"></div>
        <script>
          const b = document.getElementById('buy');
          setTimeout(() => { b.disabled = ${greyed ? 'true' : 'false'}; }, 900);
          const STALL = ${stall ? 'true' : 'false'};
          const openCheckout = () => { const f = document.createElement('iframe');
            f.src = ${JSON.stringify(eula === 'epichost' ? 'https://www.epicgames.com/purchase?fab=1' : '/payment/web/purchase?offers=1-ns-off')}; f.style.width = '600px'; f.style.height = '400px';
            document.getElementById('modal').append(f); };
          b.onclick = () => {
            if (STALL) return;
            if (!${eula && eula !== 'epichost' ? 'true' : 'false'} || localStorage.eulaOk) return openCheckout();
            if (${eula === 'fabkit' ? 'true' : 'false'}) {
              const d = document.createElement('dialog');
              d.innerHTML = '<div class="fabkit-Stack"><div class="fabkit-Checkbox-root"><span class="box"><input type="checkbox" id="req" style="position:absolute;opacity:0;width:1px;height:1px"></span>' +
                '<label for="req" class="fabkit-Checkbox-label"><span>I have read and agree to the Fab </span><a href="#">End User License Agreement</a> *</label></div>' +
                '<div class="fabkit-Checkbox-root"><span class="box"><input type="checkbox" id="news" style="position:absolute;opacity:0;width:1px;height:1px"></span><label for="news">Send me news, surveys and offers from Fab</label></div>' +
                '<div><button>Cancel</button><button id="acc" aria-disabled="true">Accept</button></div></div>';
              document.body.append(d); d.showModal();
              const req = d.querySelector('#req'), acc = d.querySelector('#acc');
              req.onchange = () => acc.setAttribute('aria-disabled', String(!req.checked));
              acc.onclick = () => { if (acc.getAttribute('aria-disabled') === 'true') return;
                window.__news = d.querySelector('#news').checked; fetch(d.querySelector('#news').checked ? '/news-ticked' : '/x');
                d.close(); d.remove(); localStorage.eulaOk = '1'; fetch('/eula-accepted'); openCheckout(); };
              return;
            }
            const d = document.createElement('div'); d.setAttribute('role', 'dialog');
            d.innerHTML = '<label><input type="checkbox" id="req"> I have read and agree to the Fab <a href="#">End User License Agreement</a> *</label>' +
              '<label><input type="checkbox" id="news"> Send me news, surveys and offers from Fab</label>' +
              '<button>Cancel</button><button id="acc" disabled>Accept</button>';
            document.body.append(d);
            const req = d.querySelector('#req'), acc = d.querySelector('#acc');
            req.onchange = () => { acc.disabled = !req.checked; };
            acc.onclick = () => { window.__news = d.querySelector('#news').checked; d.remove(); localStorage.eulaOk = '1'; fetch('/eula-accepted'); openCheckout(); };
          };
        </script>`));
    }
    if ((u.host === 'www.epicgames.com' && u.pathname === '/purchase') || (u.host === 'www.fab.com' && u.pathname === '/payment/web/purchase')) {
      const body = paid
        ? `<div role="dialog"><p>VLGS 2D Sidescroller Framework</p><p>Total $9.99</p><button id="po">Add to library</button></div>`
        : `<div role="dialog"><p>VLGS 2D Sidescroller Framework — $0.00</p><p>This is free. Add it to your library to get started.</p><button id="po">Add to library</button></div>`;
      return route.fulfill(html(`${body}<script>document.getElementById('po').onclick = () => { fetch('/clicked');
        if (${captcha ? 'true' : 'false'}) { const f = parent.document.createElement('iframe'); f.src = 'https://newassets.hcaptcha.com/captcha/v1/abc/static/hcaptcha.html#frame=challenge';
          f.style.cssText = 'width:1px;height:1px;opacity:0'; parent.document.body.append(f); return; }
        setTimeout(() => { document.body.innerHTML = '<h2>It&rsquo;s all yours</h2><p>Thanks for your purchase!</p>'; }, 600); };</script>`));
    }
    if (u.pathname === '/clicked') { st.clicked = true; st.clicks = (st.clicks || 0) + 1; return route.fulfill({ body: '' }); }
    if (u.pathname === '/eula-accepted') { st.eula = true; return route.fulfill({ body: '' }); }
    if (u.pathname === '/news-ticked') { st.news = true; return route.fulfill({ body: '' }); }
    if (u.pathname === '/ticked-early') { st.tickedEarly = true; return route.fulfill({ body: '' }); }
    return route.fulfill({ status: 404, body: '' });
  });
}

/** IndieGala with one freebie (listed only) and the wheel on its showcase page. */
async function wheelRoutes(ctx, st) {
  await ctx.route(/indiegala\.com/, async (route) => {
    const req = route.request(); const u = new URL(req.url()); st.hits.push(`${req.method()} ${u.host}${u.pathname}`);
    if (u.host === 'freebies.indiegala.com' && u.pathname === '/') {
      return route.fulfill(html('<div class="products-col"><div class="products-col-inner"><a class="fit-click" href="/lantern-keeper"></a><div class="product-title">Lantern Keeper</div></div></div>'));
    }
    if (u.pathname === '/ajax/fortune-wheel-redeem') {
      st.spins = (st.spins || 0) + 1;
      if (st.refuse) return route.fulfill({ status: 500, body: '' });
      st.used = true;
      return route.fulfill({ json: { status: 'ok' } });
    }
    if (u.pathname === '/showcase') {
      return route.fulfill(html(`<div id="main-menu-user"><div class="${st.loggedOut ? 'notlogged' : 'logged'}">me</div></div>
        <li class="menu-fortune-wheel">${st.used ? 'Wheel of Fortune' : '<a href="#">Wheel of Fortune ready!</a>'}</li><div id="w"></div>
        ${st.used ? '' : `<script>setTimeout(() => {
          w.innerHTML = '<div class="fortune-wheel-outer"><button>Spin</button><div class="fortune-wheel-results"><h5></h5></div></div>';
          w.querySelector('button').onclick = () => {
            fetch('/ajax/fortune-wheel-redeem', { method: 'POST' });
            w.querySelector('.fortune-wheel-results').innerHTML = '<h5>Congrats!</h5><h4>You win:10 GalaSilver</h4>';
            setTimeout(() => { document.querySelector('.menu-fortune-wheel').textContent = 'Wheel of Fortune'; }, 2000);
          };
        }, 1000);</script>`}`));
    }
    return route.fulfill({ status: 404, body: '' });
  });
}

/** STOVE's search and a game page with its order window, as seen live (Dec 2026). */
async function stoveRoutes(ctx, st, o = {}) {
  const answer = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'stove-search.json'), 'utf8'));
  const day = 86_400_000;
  answer.value.contents = answer.value.contents.filter((p) => p.product_no === 900001).slice(0, 1);
  for (const p of answer.value.contents) p.amount.discount_period = { start: Date.now() - day, end: Date.now() + day };
  st.owned = !!o.owned;
  st.orders = 0;
  await ctx.route(/onstove\.com/, (route) => {
    const req = route.request(); const u = new URL(req.url()); st.hits.push(`${req.method()} ${u.host}${u.pathname}`);
    if (u.host === 'api.onstove.com') {
      st.nation = req.headers()['x-nation'];
      if (req.headers().cookie) st.leaked = true;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) });
    }
    if (u.pathname === '/__fgc/order') {
      st.orders++;
      st.pressedBy = u.searchParams.get('by');
      st.boxes = u.searchParams.get('boxes');
      if (!o.lost) st.owned = true;
      return route.fulfill({ status: 204, body: '' });
    }
    if (u.pathname.includes('/cart')) st.cart = true;
    if (u.pathname !== '/en/games/900001') return route.fulfill({ status: 404, body: '' });
    return route.fulfill(html(`<title>Sample Quest Discount | 100% Off | STOVE</title>
      <script type="application/ld+json">{"@type":"Product","name":"Sample Quest","offers":{"@type":"Offer","price":0,"priceCurrency":"USD"}}</script>
      <div id="gnb"></div><p>Its bonus chapter is not available in your region.</p>
      <a href="/en/games/5"><span><span>In Library</span></span> Some other game</a>
      <aside><div id="tag"></div><h2>Sample Quest</h2><s>$4.99</s> 100% <b>$0.00</b><div id="cta"></div></aside><div id="modal"></div>
      <script>
        const $ = (id) => document.getElementById(id);
        let by = 'extension';
        setTimeout(() => {
          $('gnb').innerHTML = ${o.loggedOut ? `'<button class="$gnb-user-button-login" style="display:none"><span>Log In</span></button>'` : `'<button id="gnb-user-menu-button-target">me</button>'`};
          ${st.owned
            ? `$('tag').innerHTML = '<span class="badge"><span> In Library </span></span>'; $('cta').innerHTML = '<button>Play</button>';`
            : `$('cta').innerHTML = '<button type="button"><span> Buy Now </span></button><button type="button"><span> Cart </span></button>';
               $('cta').children[0].onclick = open; $('cta').children[1].onclick = () => fetch('/en/cart/add');`}
        }, 1200);
        function open() {
          setTimeout(() => {
            $('modal').innerHTML = \`<div class="window"><div><h3>Order/Payment</h3><input id="buy-now-max-discount" type="checkbox" disabled>
              <p>${o.inOrder || 'Sample Quest'}</p> $0.00 <s>$4.99</s></div>
              <div><dl><dt>Product Price</dt> <dd>$4.99</dd></dl><dl><dt>Final Payment Amount</dt> <dd>${o.total || '$0.00'}</dd></dl>
              ${o.consent ? '<label><input type="checkbox" class="c"> I agree to the terms of use</label><label><input type="checkbox" class="c"> I agree that my personal data goes to a third party</label>' : ''}
              <p>I have reviewed and agree to <a href="#">the notes</a> and order details.</p>
              <button type="button" id="buy"><span> ${o.button || 'Purchase $0.00'} </span></button></div></div>\`;
            $('buy').onclick = () => {
              const boxes = [...document.querySelectorAll('.c')].map((c) => c.checked).join();
              fetch('/__fgc/order?by=' + by + '&boxes=' + boxes).then(() => { $('modal').innerHTML = ''; });
            };
            ${o.userPresses ? `setTimeout(() => { by = 'user'; $('buy')?.click(); }, ${o.userPresses});` : ''}
          }, 700);
        }
      </script>`));
  });
}

/** (No redirects in mocks: the browser would follow them to the real site.)
 *  itch.io's sales list and one creator's game, purchase and download pages. */
async function itchRoutes(ctx, st, o = {}) {
  st.end = new Date(Date.now() + 5 * 86_400_000).toISOString().replace(/\.\d+Z$/, 'Z');
  st.owned = !!o.owned;
  const game = 'https://paper-owl.itch.io/lantern-bay';
  const data = () => `<script>init({"id":101,"min_price":499,"actual_price":${o.price ?? 0}});</script>`;
  const panel = o.loggedOut ? '<div class="user_panel_widget"><a href="https://itch.io/login">Log in</a></div>' : '';
  const buy = `<a href="${game}/purchase" class="button buy_btn">Download or claim</a>`;
  await ctx.route(/itch\.(io|zone)/, async (route) => {
    const req = route.request(); const u = new URL(req.url()); st.hits.push(`${req.method()} ${u.host}${u.pathname}`);
    if (u.host === 'itch.io' && req.headers().cookie) st.leaked = true;
    if (u.host === 'itch.io' && u.pathname === '/sales') {
      if (u.searchParams.has('page')) return route.fulfill(html('<p>No more</p>'));
      return route.fulfill(html(`<div data-game_id="101" class="game_cell"><a class="title game_link" href="${game}">Lantern Bay</a>
        <a class="price_tag meta_tag sale" title="Pay $0 or more for this game" href="/s/${o.sale || 9001}/winter-sale"><div class="price_value">$0</div><div class="sale_tag">-100%</div></a></div>`));
    }
    if (u.host === 'itch.io' && /^\/s\/\d+\/winter-sale$/.test(u.pathname)) {
      return route.fulfill(html(`<h1 class="promotion_title">Winter</h1><span class="percent_off">100%</span><span class="promotion_dates">ends <abbr>${st.end}</abbr></span>`));
    }
    if (u.host !== 'paper-owl.itch.io') return route.fulfill({ status: 404, body: '' });
    if (u.pathname === '/lantern-bay' && o.broken) return route.fulfill({ ...html('<h1>Too many requests</h1>'), status: 429 });
    if (u.pathname === '/lantern-bay') {
      const banner = st.owned ? '<div class="purchase_banner">You own this game <span class="ownership_reason">Claimed</span></div>' : '';
      return route.fulfill(html(`${panel}${banner}<h1>Lantern Bay</h1>${buy}${data()}`));
    }
    if (u.pathname === '/lantern-bay/purchase') {
      if (req.method() === 'POST') { st.paid = true; return route.fulfill(html('PAID')); }
      return route.fulfill(html(`<form class="buy_form" method="post" action="${game}/purchase" data-opts='{"logged_in":${!o.loggedOut}}'>
        <a href="" class="direct_download_btn" onclick="event.preventDefault();location.href='${game}/download/key123'">No thanks, just take me to the downloads</a>
        <input name="price" type="text" value="${o.box || '$0.00'}"><button type="button">$1.00</button><input type="email" name="email"><button type="submit">Pay with PayPal</button></form>${data()}`));
    }
    if (u.pathname === '/lantern-bay/claim-key') {
      st.claims = (st.claims || 0) + 1;
      if (!o.refuse) st.owned = true;
      return route.fulfill({ status: 204, body: '' });
    }
    if (u.pathname === '/lantern-bay/download/key123') {
      st.downloads = true;
      const box = st.owned || o.downloadOnly ? '' : `<div class="claim_to_download_box"><form method="post" action="${game}/claim-key?sig=x" onsubmit="event.preventDefault();fetch(this.action,{method:'POST'}).then(()=>location.reload())"><input type="hidden" name="csrf_token" value="t"><button class="button">${o.loggedOut ? 'Create account to claim' : 'Claim game'}</button></form></div>`;
      const flash = st.claims && !o.refuse && !o.noNotice ? '<div class="global_flash notice">The game is now linked to your account</div>' : '';
      return route.fulfill(html(`${panel}${flash}<h1>Download</h1>${box}`));
    }
    return route.fulfill({ status: 404, body: '' });
  });
}

/** Watches the game's tab for the "needs you" bar, and the notification that comes with it. */
async function watchBanner(ctx, st, sw) {
  while (!st.bannerGone) {
    await new Promise((r) => setTimeout(r, 400));
    const page = ctx.pages().find((p) => p.url().includes('/p/hollow-lantern'));
    try {
      const bar = await page.evaluate(() => {
        const host = document.getElementById('fgc-banner');
        return host && { text: host.shadowRoot.textContent, clicks: getComputedStyle(host).pointerEvents, title: document.title };
      });
      if (bar && !st.banner) {
        st.banner = bar;
        await new Promise((r) => setTimeout(r, 500));
        st.attnShown = Object.keys(await sw.evaluate(() => chrome.notifications.getAll())).some((n) => n.startsWith('fgc-attn-'));
      } else if (!bar && st.banner) {
        st.bannerGone = true;
        st.titleAfter = await page.title();
      }
    } catch {} // the tab isn't open yet, is reloading, or has closed
    if (st.done) return;
  }
}
const bannerOk = (s, st) =>
  s.claimed['epic:hollow-lantern']?.how === 'claimed' && !s.attempts?.['epic:hollow-lantern'] &&
  /security check on this page/.test(st.banner?.text || '') && st.banner.clicks === 'none' && /^⚠/.test(st.banner.title) &&
  st.attnShown === true && !/^⚠/.test(st.titleAfter || '') &&
  s.log.filter((l) => /needs you: captcha/.test(l.msg)).length === 1 && s.log.some((l) => /thanks, carrying on/.test(l.msg));

async function epicRoutes(ctx, st, { paid, base, limit = false, limitLate = false, flip, ja, neverOwned, region, cloudflare, cfLoop, frameCaptcha }) {
  st.owned = false;
  if (frameCaptcha) await ctx.route(/hcaptcha\.com/, (r) => r.fulfill(html('captcha')));
  await ctx.route(/epicgames\.com/, async (route) => {
    const req = route.request(); const u = new URL(req.url()); st.hits.push(`${req.method()} ${u.host}${u.pathname}`);
    if (u.pathname.includes('freeGamesPromotions')) {
      return route.fulfill({ json: { data: { Catalog: { searchStore: { elements: [{
        title: 'Hollow Lantern', id: 'off1', namespace: 'ns1', description: 'Drowned city.', offerType: 'BASE_GAME',
        price: { totalPrice: { discountPrice: 0, originalPrice: 1999 } },
        catalogNs: { mappings: [{ pageSlug: 'hollow-lantern', pageType: 'productHome' }] },
        keyImages: [{ type: 'OfferImageWide', url: 'https://cdn.invalid/img.jpg' }],
        promotions: { promotionalOffers: [{ promotionalOffers: [{ startDate: iso(-1), endDate: iso(5), discountSetting: { discountPercentage: 0 } }] }], upcomingPromotionalOffers: [] },
      }, ...(cfLoop ? [{
        title: 'Second Lantern', id: 'off2', namespace: 'ns2', description: 'Another one.', offerType: 'BASE_GAME',
        price: { totalPrice: { discountPrice: 0, originalPrice: 999 } },
        catalogNs: { mappings: [{ pageSlug: 'second-lantern', pageType: 'productHome' }] },
        keyImages: [],
        promotions: { promotionalOffers: [{ promotionalOffers: [{ startDate: iso(-1), endDate: iso(6), discountSetting: { discountPercentage: 0 } }] }], upcomingPromotionalOffers: [] },
      }] : []), {
        // Holiday-sale mystery game: listed as upcoming, never claimed.
        title: 'Mystery Game 9 - Holiday Sale', id: 'mys9', namespace: 'nsm', description: 'Mystery Game 9 - Holiday Sale', offerType: 'BASE_GAME',
        price: { totalPrice: { discountPrice: 0, originalPrice: 0 } },
        catalogNs: { mappings: [{ pageSlug: 'mystery-game-9', pageType: 'productHome' }] },
        keyImages: [],
        promotions: { promotionalOffers: [], upcomingPromotionalOffers: [{ promotionalOffers: [{ startDate: iso(1), endDate: iso(2), discountSetting: { discountPercentage: 0 } }] }] },
      }] } } } } });
    }
    if (region && u.pathname === '/graphql' && /offerRegions/.test(req.postData() || '')) {
      const { variables } = JSON.parse(req.postData());
      const offers = Object.keys(variables).filter((k) => /^n\d+$/.test(k)).map((k) => k.slice(1));
      return route.fulfill({ json: { data: { Catalog: Object.fromEntries(offers.map((i) =>
        [`o${i}`, { countriesBlacklist: variables[`i${i}`] === 'off1' ? region.blocked : null, countriesWhitelist: null }])) } } });
    }
    if (region && u.pathname === '/id/api/location') {
      return region.country ? route.fulfill({ json: { country: region.country, city: 'Testville' } }) : route.fulfill({ status: 503, body: '' });
    }
    if (u.pathname === '/graphql') return route.fulfill({ json: { data: { Catalog: { searchStore: { elements: [], paging: { total: 0 } } } } } });
    if (u.pathname === '/__fgc/passed') {
      st.cfPassed = !cfLoop;
      return route.fulfill({ status: 204, body: '' });
    }
    if (cloudflare && !st.cfPassed && u.pathname.startsWith('/en-US/p/hollow-lantern')) {
      return route.fulfill(html(`<title>Nur einen Moment…</title><div id="box">Bitte bestätigen</div>
        <script>window._cf_chl_opt = { cType: 'managed' };
          setTimeout(() => { document.title = ''; document.getElementById('box').remove(); }, 18000);
          setTimeout(() => fetch('/__fgc/passed').then(() => location.reload()), 21000);</script>`));
    }
    if (u.pathname.startsWith('/en-US/p/hollow-lantern')) {
      return route.fulfill(html(`<egs-navigation isloggedin="${flip ? 'false' : 'true'}"></egs-navigation>
        ${flip ? `<script>setTimeout(() => document.querySelector('egs-navigation').setAttribute('isloggedin', 'true'), 2000);</script>` : ''}
        <div id="webPurchaseContainer"></div>
        <aside><button data-testid="purchase-cta-button">${st.owned ? 'In Library' : 'Loading'}</button></aside>
        <script>
          const b = document.querySelector('[data-testid="purchase-cta-button"]');
          const GET = ${ja ? "'入手する'" : "'Get'"};
          setTimeout(() => { if (b.textContent === 'Loading') b.textContent = GET; }, 800);
          b.addEventListener('click', () => {
            if (b.textContent !== GET) return;
            const f = document.createElement('iframe');
            f.src = 'https://www.epicgames.com/store/purchase?offers=1-ns1-off1';
            f.style.width = '600px'; f.style.height = '400px';
            document.getElementById('webPurchaseContainer').append(f);
          });
          window.addEventListener('message', (e) => { if (e.data === 'done') b.textContent = 'In Library'; });
        </script>`));
    }
    // The order reaches "Epic": the game is in the library from now on (unless the scenario says it never arrives).
    if (u.pathname === '/__fgc/ordered') {
      if (!neverOwned) st.owned = true;
      return route.fulfill({ status: 204, body: '' });
    }
    if (u.pathname.startsWith('/store/purchase')) {
      const body = ja
        // Japanese account. Paid: the order button still says "add to library", so only the total can tell.
        ? `<h2>購入手続き</h2><div class="order-summary"><span>合計</span><span>${paid ? '¥2,050' : '無料'}</span></div><button id="po">ライブラリに追加</button>`
        : limit && !st.limitOver
        ? `<h2>Checkout</h2><p>You are currently unable to download any more free games at this time. Please try again later.</p>`
        : base
        ? `<h2>Checkout</h2><div class="payment-alert--ERROR">You must own the base game to purchase this add-on.</div><button id="po" disabled>Place Order</button>`
        : paid
        ? `<h2>Checkout</h2><div class="order-summary"><span>Total</span><span>$19.99</span></div><button id="po">Place Order</button>`
        : `<h2>Checkout</h2><div class="order-summary"><span>Total</span><span>Free</span></div><button id="po">Add to Library</button>`;
      const captcha = frameCaptcha
        ? `<iframe id="hc" src="https://newassets.hcaptcha.com/captcha/v1/abc" style="width:300px;height:300px"></iframe>
           <script>document.getElementById('po').disabled = true;
             setTimeout(() => { document.getElementById('hc').remove(); document.getElementById('po').disabled = false; }, ${frameCaptcha});</script>`
        : '';
      return route.fulfill(html(`${body}${captcha}
        <script>document.getElementById('po').onclick = () => { window.__clicked = true; fetch('/__fgc/ordered'); setTimeout(() => {
          document.body.innerHTML = '${limitLate ? '<p>You are currently unable to download any more free games at this time.</p>' : '<h1>Thanks for your order!</h1>'}'; ${limitLate ? '' : "parent.postMessage('done', '*');"} }, 700); };</script>`));
    }
    return route.fulfill({ status: 404, body: '' });
  });
}

if (scenario === '--list') {
  console.log(Object.keys(scenarios).join('\n'));
  process.exit(0);
}

(async () => {
  const sc = scenarios[scenario];
  if (!sc) throw new Error(`unknown scenario "${scenario}" (see --list)`);
  const ext = testBuild(`ext-${scenario}`);
  const profile = path.join(WORK, `profile-${scenario}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(profile, launchOptions(ext));
  const st = { hits: [] };
  await ctx.route(/\.(invalid)\/|^https:\/\/x\//, (r) => r.fulfill({ status: 404, body: '' }));
  await sc.routes(ctx, st);

  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const errors = [];
  sw.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (process.env.FGC_DEBUG) console.log('sw:', m.type(), m.text());
  });
  if (process.env.FGC_DEBUG) {
    ctx.on('requestfailed', (r) => console.log('requestfailed:', r.resourceType(), r.url().slice(0, 100), r.failure()?.errorText));
    ctx.on('response', (r) => { if (r.request().resourceType() === 'document') console.log('document:', r.status(), r.url().slice(0, 100)); });
    ctx.on('page', (p) => {
      p.on('framenavigated', (f) => { if (f === p.mainFrame()) console.log('navigated:', f.url().slice(0, 100)); });
      p.on('console', (m) => console.log('page:', p.url().slice(0, 60), m.type(), m.text()));
      p.on('pageerror', (e) => console.log('pageerror:', p.url().slice(0, 60), e.message));
    });
  }
  const id = new URL(sw.url()).host;
  // Wait for onInstalled to store the defaults.
  for (let i = 0; i < 50; i++) {
    const { settings } = await sw.evaluate(() => chrome.storage.local.get('settings'));
    if (settings) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  await sw.evaluate(async ({ stores, extra, newDefaults }) => {
    const { settings } = await chrome.storage.local.get('settings');
    for (const k of Object.keys(settings.stores)) settings.stores[k] = stores.includes(k);
    // Scenarios were written for the 2.0.0 defaults; pin them unless a scenario tests today's.
    if (!newDefaults) Object.assign(settings, { autoClaim: true, steamIncludeDlc: false, steamSkipMature: false, steamSkipAi: false, gogUnsubscribe: false, fabAcceptEula: false, primeRedeemGog: true });
    Object.assign(settings, extra, { welcomeDone: true });
    await chrome.storage.local.set({ settings });
    await chrome.alarms.clear('fgc-soon');
  }, { stores: sc.stores, extra: sc.settings || {}, newDefaults: !!sc.newDefaults });

  // Tell tests/run.cjs the browser is up, so it can launch the next one.
  console.log('fgc:launched');
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`popup: ${e.message}`));
  await page.goto(`chrome-extension://${id}/popup/popup.html`);
  await page.click('#runBtn');
  if (sc.during) sc.during(ctx, st, sw);
  const t0 = Date.now();
  let s;
  while (Date.now() - t0 < (sc.maxWait || 120000)) {
    s = await sw.evaluate(() => chrome.storage.local.get(null));
    if (s.lastRun && !s.running) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const waitIdle = async () => {
    await new Promise((r) => setTimeout(r, 1500));
    const t1 = Date.now();
    while (Date.now() - t1 < 120000) {
      s = await sw.evaluate(() => chrome.storage.local.get(null));
      if (!s.running) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    s = await sw.evaluate(() => chrome.storage.local.get(null));
  };
  st.done = true;
  if (sc.after) await sc.after(page, sw, st, waitIdle);
  if (sc.probe) await sc.probe(ctx, st);
  let ok = false;
  try { ok = !!sc.expect(s, st); } catch (e) { console.log("expect threw:", e.message); }
  if (st.gap !== undefined) console.log('gap between Fab claims:', st.gap, 's');
  if (sc.after) console.log('after:', JSON.stringify({ reply: st.reply, firstStatus: st.firstStatus, buttonShown: st.buttonShown, buttonText: st.buttonText }));
  if (st.snapshot) console.log('lists when Steam started claiming:', JSON.stringify(st.snapshot));
  if (st.spread !== undefined) console.log('first contact spread across stores:', st.spread, 'ms');
  if (sc.probe) console.log('probe:', JSON.stringify({ boxTicked: st.boxTicked, title: st.title, clicks: st.clicks }));
  console.log(`[${scenario}] ${ok ? 'PASS' : 'FAIL'}`);
  console.log('claimed:', JSON.stringify(s.claimed));
  console.log('attempts:', JSON.stringify(s.attempts));
  console.log('storeStatus:', JSON.stringify(s.storeStatus));
  console.log('log:', s.log.map((l) => l.msg).join(' | '));
  if (st.banner) console.log('banner:', JSON.stringify({ ...st.banner, gone: st.bannerGone, notified: st.attnShown, titleAfter: st.titleAfter }));
  if (!ok) console.log('hits:', st.hits.join(', '));
  if (errors.length) console.log('errors:', errors.join(' | '));
  console.log('tabs left:', ctx.pages().map((p) => p.url()).filter((u) => !u.startsWith('chrome-extension')));
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
  fs.rmSync(ext, { recursive: true, force: true });
  process.exit(ok ? 0 : 2);
})().catch((e) => { console.error(e); process.exit(1); });
