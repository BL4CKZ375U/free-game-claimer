// Epic Games Store: product page -> "Get" -> checkout (iframe) -> "Add to Library".
// Safety: the checkout is only confirmed when Epic shows a free order. A paid
// "Place Order" with a non-zero total is never clicked.
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled, visible } = FGC;
  const inFrame = window !== window.top;
  // 'verify' (after a claim): only reads the product page's button, never clicks.
  if (task.mode !== 'claim' && task.mode !== 'verify') return inFrame ? null : { status: 'error', message: 'Unsupported mode' };
  if (task.mode === 'verify' && inFrame) return null;

  const set = (list) => new Set(list.map((s) => s.toLowerCase()));
  // Signed-in accounts get Epic's pages in the account's language, whatever the URL says,
  // so the labels cover the store's 16 languages (en, de, es, fr, it, pl, pt-BR, ru, tr,
  // zh-CN, zh-Hant, ja, ko, ar, th). A label missing here means no click, never a wrong one;
  // a paid-order or "Total" label added here only makes the price check stricter.
  const L = {
    get: set([
      'Get', 'Holen', 'Erhalten', 'Obtener', 'Obtenir', 'Ottieni', 'Zdobądź', 'Pobierz', 'Obter', 'Получить', 'Al', 'Ücretsiz Al',
      '获取', '獲取', '取得', '入手', '入手する', '받기', 'احصل عليه', 'รับ',
    ]),
    owned: set([
      'In Library', 'Owned', 'In der Bibliothek', 'En la biblioteca', 'Dans la bibliothèque', 'Nella libreria',
      'W bibliotece', 'Na Biblioteca', 'В библиотеке', 'Kütüphanede', '已在库中', '库中', '在收藏庫中', 'ライブラリに所有',
      'ライブラリ内', '라이브러리에 있음', 'في المكتبة', 'อยู่ในคลัง',
    ]),
    buyNow: set([
      'Buy Now', 'Jetzt kaufen', 'Comprar ahora', 'Acheter', 'Acheter maintenant', 'Compra ora', 'Acquista ora', 'Kup teraz',
      'Compre agora', 'Comprar agora', 'Купить сейчас', 'Şimdi Satın Al', '立即购买', '立即購買', '今すぐ購入', '지금 구매',
      'اشترِ الآن', 'ซื้อเลย',
    ]),
    freeOrder: set([
      'Add to Library', 'Zur Bibliothek hinzufügen', 'Añadir a la biblioteca', 'Agregar a la biblioteca',
      'Ajouter à la bibliothèque', 'Aggiungi alla libreria', 'Dodaj do biblioteki', 'Adicionar à Biblioteca',
      'Добавить в библиотеку', 'Kütüphaneye Ekle', '添加到库', '新增至收藏庫', 'ライブラリに追加', '라이브러리에 추가',
      'إضافة إلى المكتبة', 'เพิ่มไปยังคลัง',
    ]),
    paidOrder: set([
      'Place Order', 'Bestellung aufgeben', 'Realizar pedido', 'Passer la commande', 'Effettua ordine', 'Złóż zamówienie',
      'Fazer pedido', 'Разместить заказ', 'Оформить заказ', 'Sipariş Ver', '下订单', '下單', '下訂單', '注文する', '주문하기',
      'تقديم الطلب', 'สั่งซื้อ',
    ]),
    accept: set(['I Accept', 'I Agree', 'Accept', 'Continue', 'Yes, continue', 'Got it']),
  };
  const label = (el) => text(el).toLowerCase();
  // An add-on whose base game you don't own: Epic refuses the order. That won't change
  // by retrying, so it's "unavailable" (you can still use "Try anyway").
  const NEEDS_BASE =
    /(you )?(must|need to) own the base game|requires? (you to own )?the base game (to|in order to) (purchase|get|buy|claim)|base game (is )?required to (purchase|get|claim)/i;
  const done = /thanks for your order|thank you for your order|it[’']s all yours|has been added to your library|order (is )?complete/i;
  const launcherPrompt =
    '#launcher-onboard-install-prompt-title, #launcher-onboard-rewards-intro-title, #launcher-onboard-install-retry-title';

  // Login page: the session has expired.
  if (/^(\/[a-z]{2}(-[a-z]{2})?)?\/(id\/)?login(\/|$)/i.test(location.pathname)) {
    return inFrame ? null : { status: 'notLoggedIn' };
  }

  /* ---------------------------------------------------------- checkout */
  // The amount next to a "Total" label, if it is a non-zero price; false otherwise.
  // The value next to a "Total" label: its own row first, then one level up.
  const totalRow = (el) => {
    for (let node = el.parentElement, i = 0; node && i < 2; node = node.parentElement, i++) {
      // Arabic-script digits read as 0-9, so a price in them still counts as a price.
      const rest = text(node).replace(text(el), '').trim()
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
        .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
      if (rest) return rest.slice(0, 40);
    }
    return '';
  };
  const TOTAL = /^(total|totale|gesamt|gesamtsumme|summe|razem|suma|итого|всего|toplam|合計|合计|总计|總計|총계|합계|الإجمالي|المجموع|ยอดรวม|รวม)[:：]?$/i;
  const FREE_WORD = /^(free|kostenlos|gratis|gratuit|gratuito|grátis|darmowe|bezpłatnie|za darmo|бесплатно|ücretsiz|免费|免費|無料|무료|مجاني|مجانًا|ฟรี)$/i;
  const totalLabels = () => [...document.querySelectorAll('body *')].filter((el) => !el.children.length && TOTAL.test(text(el)));
  const paidTotal = () => {
    for (const el of totalLabels()) {
      const rest = totalRow(el);
      if (FREE_WORD.test(rest)) continue;
      if (/[1-9]/.test(rest.replace(/[^\d]/g, ''))) return rest.match(/[^\s\d]*\s?\d[\d.,\s]*\S*/)?.[0].trim() || rest;
    }
    return false;
  };
  const freeTotal = () => totalLabels().some((el) => FREE_WORD.test(totalRow(el)) || /^\D*0+([.,]0+)?\D*$/.test(totalRow(el)));

  // Epic's own block after many claims (seen in English only; elsewhere it stays an ordinary error).
  const LIMIT = /unable to (download|claim|get) any more free (games|items)/i;
  const limited = { status: 'limited', message: "Epic isn't giving this account more free games for now. Trying again tomorrow" };

  async function checkout() {
    const end = Date.now() + 4 * 60_000;
    let clickedAt = 0;
    let paidSeenAt = 0;
    while (Date.now() < end + FGC.paused()) {
      await FGC.handleCaptcha();
      if (LIMIT.test(text(document.body))) return limited;
      if (done.test(text(document.body))) return { status: 'claimed' };
      if (NEEDS_BASE.test(text(document.body))) {
        return { status: 'unavailable', message: 'Epic needs the base game first (this is an add-on)' };
      }

      const buttons = [...document.querySelectorAll('button')].filter(visible);
      for (const b of buttons) if (L.accept.has(label(b)) && !isDisabled(b)) click(b);

      const free = buttons.find(
        (b) => !isDisabled(b) && L.freeOrder.has(label(b)) && !b.querySelector('.payment-loading--loading')
      );
      const paid = buttons.find((b) => L.paidOrder.has(label(b)));
      const total = paidTotal();

      if (total && (free || paid)) return { status: 'notFree', message: `Not free for you (total ${total})` };
      if (free && Date.now() - clickedAt > 10_000) {
        clickedAt = Date.now();
        FGC.log('confirming the free order');
        click(free);
      } else if (paid && !free) {
        // Older checkout: "Place Order" only with an explicit free total.
        if (freeTotal() && !isDisabled(paid)) {
          if (Date.now() - clickedAt > 10_000) {
            clickedAt = Date.now();
            FGC.log('placing the free order');
            click(paid);
          }
        } else if (!paidSeenAt) {
          paidSeenAt = Date.now();
        } else if (Date.now() - paidSeenAt > 20_000) {
          return { status: 'notFree', message: 'The checkout asks for payment' };
        }
      }

      const err = document.querySelector('.payment-alert--ERROR, [class*="payment-alert"][class*="error" i]');
      if (err && visible(err) && clickedAt && Date.now() - clickedAt > 5000) {
        return { status: 'error', message: text(err).slice(0, 200) };
      }
      await sleep(1000);
    }
    return null;
  }

  if (inFrame) {
    if (!/epicgames\.com$/.test(location.hostname)) return null;
    return checkout();
  }
  if (/^(\/[a-z]{2}(-[a-z]{2})?)?\/(checkout|purchase)(\/|$)/i.test(location.pathname)) {
    return (await checkout()) || { status: 'timeout', message: 'The checkout did not finish' };
  }
  if (/^\/site\//.test(location.pathname)) {
    return { status: 'error', message: 'Epic sent the tab to a non-store page' };
  }

  /* ------------------------------------------------------ product page */
  const buyButtons = () =>
    [
      ...document.querySelectorAll(
        'button[class*="_sidebarBuyButton_"], [data-testid="purchase-cta-button"], aside button, section[class*="_sidebar_"] button'
      ),
    ].filter(visible);
  const findGet = () => buyButtons().find((b) => L.get.has(label(b)) && !isDisabled(b));
  const ownedCount = () => buyButtons().filter((b) => L.owned.has(label(b))).length;

  // Wait for the page to settle into a known state.
  let state = null;
  let signedOutSince = 0;
  await waitFor(
    () => {
      if (FGC.detectCaptcha()) return (state = 'captcha');
      const nav = document.querySelector('egs-navigation');
      // The header can say "logged out" for a moment while the page loads: only
      // believe it when it still says so 5 s later (signed out, the page shows "Get" too).
      if (nav?.getAttribute('isloggedin') === 'false') {
        if (!signedOutSince) signedOutSince = Date.now();
        return Date.now() - signedOutSince > 5000 ? (state = 'signedOut') : null;
      } else {
        signedOutSince = 0;
      }
      const gate = document.querySelector('section[data-testid="content-gate"]');
      if (gate && visible(gate)) return (state = 'gate');
      if (document.querySelector('[data-testid="content-gate-loading"]')) return null;
      if (findGet()) return (state = 'get');
      if (ownedCount()) return (state = 'owned');
      if (buyButtons().some((b) => L.buyNow.has(label(b)))) return (state = 'priced');
      return null;
    },
    { timeout: 45_000, interval: 700 }
  );

  if (task.mode === 'verify') {
    // Anything but a clear "Get" or "In Library" is "can't tell", which never undoes a claim.
    if (state === 'owned') return { status: 'owned' };
    if (state === 'get') return { status: 'notOwned' };
    return { status: 'error', message: `Could not check (${state || 'the page did not settle'})` };
  }
  if (state === 'captcha') {
    await FGC.handleCaptcha();
    location.reload(); // the reloaded page runs this script again
    return null;
  }
  if (state === 'signedOut') return { status: 'notLoggedIn' };
  if (state === 'owned') return { status: 'owned' };
  if (state === 'priced') return { status: 'notFree', message: 'No longer free (the store shows "Buy Now")' };
  if (state === 'gate') {
    const gate = document.querySelector('section[data-testid="content-gate"]');
    const gateText = `${gate.getAttribute('aria-label') || ''} ${text(gate)}`;
    if (/unavailable in your (platform or )?region|not available in your region/i.test(gateText)) {
      return { status: 'unavailable', message: 'Not available in your region' };
    }
    // Age check or parental PIN: only the user can answer it.
    FGC.attention('epicGate');
    const passed = await waitFor(() => !document.querySelector('section[data-testid="content-gate"]') && findGet(), {
      timeout: 10 * 60_000,
      interval: 1500,
    });
    if (!passed) return ownedCount() ? { status: 'owned' } : { status: 'needsAttention', message: 'Epic gate not passed' };
    FGC.attentionDone();
  }

  const getBtn = findGet();
  if (!getBtn) {
    const labels = buyButtons().map(label).filter(Boolean).slice(0, 3).join(', ');
    return { status: 'error', message: `No "Get" button (buttons: ${labels || 'none'})` };
  }

  const ownedAtGet = ownedCount();
  FGC.log('clicking Get');
  click(getBtn);

  const end = Date.now() + 4 * 60_000;
  let reclicked = false;
  while (Date.now() < end + FGC.paused()) {
    await FGC.handleCaptcha();
    if (done.test(text(document.body)) || document.querySelector(launcherPrompt)) return { status: 'claimed' };
    if (ownedCount() > ownedAtGet) return { status: 'claimed' };

    // Refused in a dialog on the page itself (not in the checkout frame).
    const dialogText = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [class*="modal" i]')].filter(visible).map(text).join(' ');
    if (LIMIT.test(dialogText)) return limited;
    if (NEEDS_BASE.test(dialogText)) return { status: 'unavailable', message: 'Epic needs the base game first (this is an add-on)' };
    // "Device not supported", mature-content or EULA dialogs on the page itself.
    for (const b of byText('[role="dialog"] button, [class*="modal" i] button', /.+/)) {
      if (L.accept.has(label(b)) && !isDisabled(b)) click(b);
    }
    // No checkout appeared: click Get once more.
    if (!reclicked && Date.now() > end - 3.5 * 60_000 && !document.querySelector('#webPurchaseContainer iframe, iframe[src*="purchase"]')) {
      reclicked = true;
      const again = findGet();
      if (again) click(again);
    }
    await sleep(1500);
  }
  return { status: 'timeout', message: 'The checkout did not finish' };
});
