// Epic Games Store: product page -> "Get" -> checkout iframe -> "Place Order".
FGC.run(async (task) => {
  const { waitFor, byText, click, text, sleep, isDisabled } = FGC;
  const inFrame = window !== window.top;
  const body = () => text(document.body);

  // Login pages (store redirects here when the session has expired).
  if (/^(\/[a-z]{2}(-[a-z]{2})?)?\/(id\/)?login(\/|$)/i.test(location.pathname)) {
    return inFrame ? null : { status: 'notLoggedIn' };
  }

  if (task.mode !== 'claim') return { status: 'error', message: 'Unsupported mode' };

  const thanks = /thanks for your order|thank you for your order|order (is )?complete|you now own|added to your library/i;

  // ---- Checkout (iframe inside the product page, or a full purchase page)
  if (inFrame || /\/purchase/.test(location.pathname)) {
    if (!/epicgames\.com$/.test(location.hostname)) return null;
    const end = Date.now() + 4 * 60_000;
    let placedAt = 0;
    while (Date.now() < end) {
      await FGC.handleCaptcha();
      if (thanks.test(body())) return { status: 'claimed' };

      for (const b of byText('button', /^(i accept|i agree|accept|continue|yes, continue|got it)$/i)) {
        if (!isDisabled(b)) click(b);
      }

      const place = byText('button', /place order|get it free|confirm/i).find(
        (b) => !isDisabled(b) && !b.querySelector('.payment-loading--loading')
      );
      if (place && Date.now() - placedAt > 8000) {
        placedAt = Date.now();
        FGC.log('placing order');
        click(place);
      }

      const err = document.querySelector('.payment-alert--ERROR, .payment-alert__content, [role="alert"]');
      if (err && /error|unable|not available|failed/i.test(text(err)) && Date.now() - placedAt > 5000) {
        return { status: 'error', message: text(err).slice(0, 200) };
      }
      await sleep(1000);
    }
    return inFrame ? null : { status: 'timeout', message: 'Checkout did not finish' };
  }

  // ---- Product page (top frame)
  await waitFor(
    () => document.querySelector('egs-navigation, [data-testid="purchase-cta-button"]'),
    { timeout: 40000 }
  );
  const nav = document.querySelector('egs-navigation');
  if (nav && nav.getAttribute('isloggedin') === 'false') return { status: 'notLoggedIn' };

  // Age gate / mature-content warning shown before the page content.
  await waitFor(() => document.querySelector('[data-testid="purchase-cta-button"]') || byText('button', /^continue$/i)[0], { timeout: 20000 });
  const gate = byText('button', /^continue$/i).find((b) => /\b(age|mature|date of birth|birthday)\b/i.test(text(b.closest('[role="dialog"], section, div')?.parentElement)));
  if (gate) {
    click(gate);
    await sleep(2000);
  }

  const cta = await waitFor(
    () => {
      const b = document.querySelector('[data-testid="purchase-cta-button"]');
      return b && !/loading/i.test(text(b)) && text(b) ? b : null;
    },
    { timeout: 30000 }
  );
  if (!cta) return { status: 'error', message: 'Could not find the Get button' };

  const ctaText = () => text(document.querySelector('[data-testid="purchase-cta-button"]'));
  if (/in library|owned/i.test(ctaText())) return { status: 'owned' };
  if (/coming soon|unavailable|not available/i.test(ctaText()))
    return { status: 'unavailable', message: `Store says "${ctaText()}"` };
  if (!/^get$|^free$|get it|claim/i.test(ctaText())) {
    return { status: 'unavailable', message: `Not free in your region ("${ctaText()}")` };
  }

  FGC.log('clicking Get');
  click(cta);

  // Wait for the checkout iframe to finish (it reports its own success),
  // handling dialogs and captchas shown in the page itself.
  const end = Date.now() + 4 * 60_000;
  let reclicked = false;
  while (Date.now() < end) {
    await FGC.handleCaptcha();
    if (/in library|owned/i.test(ctaText())) return { status: 'claimed' };
    if (thanks.test(body())) return { status: 'claimed' };

    // "This game is not supported on your device" / EULA / misc confirmation dialogs.
    for (const b of byText('[role="dialog"] button, .modal button', /^(continue|accept|i accept|yes|got it)$/i)) {
      if (!isDisabled(b)) click(b);
    }

    // No checkout appeared after a while: click Get once more.
    if (!reclicked && Date.now() > end - 3.5 * 60_000 && !document.querySelector('#webPurchaseContainer iframe, iframe[src*="purchase"]')) {
      reclicked = true;
      const b = document.querySelector('[data-testid="purchase-cta-button"]');
      if (b && /^get$/i.test(text(b))) click(b);
    }
    await sleep(1500);
  }
  return { status: 'timeout', message: 'Checkout did not finish' };
});
