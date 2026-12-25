// Shared helpers for the store page scripts. The background injects these only into
// tabs it opened for a task; injecting again into the same document is a no-op.
(() => {
  // hasOwn, not a truthy check: a page element with id="FGC" shows up as a named
  // property of window and must not be able to stop (or stand in for) these helpers.
  if (Object.hasOwn(globalThis, 'FGC')) return;
  const api = globalThis.browser ?? globalThis.chrome;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (typeof el.checkVisibility === 'function') {
      return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    }
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };

  const text = (el) => (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim();

  async function waitFor(fn, { timeout = 20000, interval = 500 } = {}) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try {
        const v = await fn();
        if (v) return v;
      } catch {}
      await sleep(interval);
    }
    return null;
  }

  /** Visible elements matching `selector` whose label matches `re`. */
  function byText(selector, re, root = document) {
    return [...root.querySelectorAll(selector)].filter(
      (el) => visible(el) && re.test(text(el) || el.getAttribute('aria-label') || el.value || '')
    );
  }

  const isDisabled = (el) =>
    !!el.disabled || el.getAttribute('aria-disabled') === 'true' || el.classList.contains('disabled');

  function click(el) {
    try {
      el.scrollIntoView({ block: 'center' });
    } catch {}
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerover', opts));
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  /** Sets an input's value so React/Vue forms notice it. */
  function setValue(input, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Cloudflare's full-page check, which replaces the store page and reloads it once passed.
  // Known by its own script, as its title is translated (and missing on Epic's version).
  // Looked for in the inline scripts once only: a document doesn't turn into one later.
  let challengeScript = null;
  function isChallengePage() {
    challengeScript ??= [...document.scripts].some((s) => !s.src && s.textContent.includes('_cf_chl_opt'));
    return challengeScript || /^just a moment/i.test(document.title.trim()) || !!document.querySelector('script[src*="/orchestrate/chl_page"]');
  }

  // Only a sized, visible challenge counts: Epic keeps a hidden 0×0 hCaptcha frame on every page.
  function detectCaptcha() {
    if (isChallengePage()) return true;
    if (document.querySelector('.cf_challenge_container, #challenge-form, #challenge-running, #px-captcha')) return true;
    const frames = [...document.querySelectorAll('iframe')].filter((f) =>
      /hcaptcha\.com|recaptcha|arkoselabs|funcaptcha|challenges\.cloudflare\.com/i.test(f.src || '')
    );
    return frames.some((f) => {
      const r = f.getBoundingClientRect();
      return r.width > 60 && r.height > 60 && visible(f);
    });
  }

  // Requests from a store page go to that same store page's origin only, so the
  // page's cookies can never travel anywhere else. Only Firefox has `content`. In Chrome a page frame named "content" appears as
  // window.content, and reading .fetch on a cross-origin one throws, which would stop
  // these helpers from loading at all.
  const inFirefox = api.runtime.getURL('').startsWith('moz-extension:');
  const rawFetch = inFirefox && globalThis.content?.fetch ? globalThis.content.fetch.bind(globalThis.content) : fetch.bind(globalThis);
  function pageFetch(url, init) {
    const target = new URL(String(url), location.href);
    if (target.origin !== location.origin) {
      return Promise.reject(new Error(`Blocked a cross-site request to ${target.host}`));
    }
    return rawFetch(target.href, { referrerPolicy: 'same-origin', ...init, credentials: 'same-origin' });
  }

  const send = (msg) => api.runtime.sendMessage(msg).catch(() => null);

  let currentTask = null;
  let lastAttention = 0;
  let ran = false;
  const originalTitle = document.title;

  // Time spent waiting for the user, so a claim's own time limits don't run out meanwhile.
  let pausedSince = 0;
  let pausedTotal = 0;
  function setPaused(on) {
    if (on) pausedSince ||= Date.now();
    else if (pausedSince) {
      pausedTotal += Date.now() - pausedSince;
      pausedSince = 0;
    }
  }

  // The bar at the top of a claim tab that needs the user. Clicks go through it, so it can
  // never cover the check itself. Its styles are kept apart from the page's.
  const BANNER_ID = 'fgc-banner';
  function showBanner(reason) {
    document.getElementById(BANNER_ID)?.remove();
    if (!reason) return;
    const host = document.createElement('div');
    host.id = BANNER_ID;
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;right:0;z-index:2147483647;pointer-events:none';
    const bar = document.createElement('div');
    bar.setAttribute('role', 'status');
    bar.style.cssText =
      'box-sizing:border-box;padding:10px 16px;background:#1b1f2a;color:#fff;border-bottom:3px solid #ffb020;' +
      'font:600 14px/1.4 system-ui,sans-serif;text-align:center';
    bar.dir = 'auto';
    const what = api.i18n.getMessage({ epicGate: 'attnEpicGate', fabEula: 'attnFabEula', stoveTerms: 'attnStoveTerms' }[reason] || 'bannerCaptcha');
    bar.textContent = `⚠ Free Game Claimer: ${what} ${api.i18n.getMessage('bannerAfter')}`;
    host.attachShadow({ mode: 'open' }).append(bar);
    document.documentElement.append(host);
  }

  const markTitle = (reason) => {
    if (document.title.startsWith('⚠')) return;
    document.title = `⚠ ${api.i18n.getMessage(reason === 'captcha' ? 'titleCaptcha' : 'titleNeedsYou')} · ${originalTitle}`;
  };

  // The background says when to show it: the check can be in a frame (Epic's checkout),
  // and only the page itself has room for the bar.
  if (window === window.top) {
    api.runtime.onMessage.addListener((msg, sender) => {
      if (sender.id !== api.runtime.id || sender.tab || msg?.type !== 'fgc:banner') return;
      showBanner(msg.reason);
      setPaused(!!msg.reason);
      if (msg.reason) markTitle(msg.reason);
      else if (document.title.startsWith('⚠')) document.title = originalTitle;
    });
  }

  const FGC = {
    api,
    sleep,
    visible,
    text,
    waitFor,
    byText,
    click,
    setValue,
    isDisabled,
    detectCaptcha,
    pageFetch,
    get task() {
      return currentTask;
    },
    log(msg) {
      return send({ type: 'fgc:log', taskId: currentTask?.id, store: currentTask?.store, msg });
    },
    attention(reason = 'captcha') {
      if (window === window.top) markTitle(reason);
      if (Date.now() - lastAttention < 15000) return;
      lastAttention = Date.now();
      return send({ type: 'fgc:attention', taskId: currentTask?.id, reason });
    },
    /** The user has done what attention() asked for. */
    attentionDone() {
      lastAttention = 0;
      return send({ type: 'fgc:attentionDone', taskId: currentTask?.id });
    },
    /** How long this page has waited for the user so far, in ms: add it to a time limit. */
    paused() {
      return pausedTotal + (pausedSince ? Date.now() - pausedSince : 0);
    },
    result(result) {
      return send({ type: 'fgc:result', taskId: currentTask?.id, result });
    },
    /** While a captcha is shown, asks the user for help and waits. True if one was seen. */
    async handleCaptcha(timeout = 10 * 60_000) {
      if (!detectCaptcha()) return false;
      // Cloudflare's page reloads once passed, and the claim starts again in the new page:
      // this one must never carry on, even if it looks finished for a moment.
      const over = () => !isChallengePage() && !detectCaptcha();
      // Cloudflare's "Just a moment…" check usually passes by itself within seconds: give it
      // that time before bringing the tab to the front and notifying the user.
      setPaused(true);
      if (!(await waitFor(over, { timeout: 15000, interval: 1000 }))) {
        this.attention('captcha');
        if (await waitFor(over, { timeout, interval: 1500 })) this.attentionDone();
      }
      setPaused(false);
      return true;
    },
    /**
     * Runs `handler(task)` once per document, only in claim tabs. It returns a
     * result object ({status, ...}) or null to stay silent (e.g. the page is about
     * to navigate, or this is a helper frame).
     */
    async run(handler) {
      if (ran) return;
      ran = true;
      const task = await send({ type: 'fgc:hello' });
      if (!task || !task.id) return;
      currentTask = task;
      const beat = setInterval(() => send({ type: 'fgc:heartbeat', taskId: task.id }), 10000);
      try {
        if (isChallengePage()) {
          // Checking the library isn't worth asking the user for: the claim stands unchecked.
          if (task.mode !== 'verify') {
            await FGC.handleCaptcha();
            return; // not passed in time: the background ends the task
          }
          await sleep(15000);
        }
        const res = await handler(task);
        if (res) await FGC.result(res);
      } catch (e) {
        await FGC.result({ status: 'error', message: String(e?.message || e) });
      } finally {
        clearInterval(beat);
      }
    },
  };

  /** @type {any} */ (globalThis).FGC = FGC;
})();
