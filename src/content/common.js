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

  // Only a sized, visible challenge counts: Epic keeps a hidden 0×0 hCaptcha frame on every page.
  function detectCaptcha() {
    if (/^just a moment/i.test(document.title.trim())) return true; // Cloudflare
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
      if (window === window.top && !document.title.startsWith('⚠')) {
        document.title = `⚠ ${reason === 'captcha' ? 'Security check' : 'Needs you'} · ${originalTitle}`;
      }
      if (Date.now() - lastAttention < 15000) return;
      lastAttention = Date.now();
      return send({ type: 'fgc:attention', taskId: currentTask?.id, reason });
    },
    result(result) {
      return send({ type: 'fgc:result', taskId: currentTask?.id, result });
    },
    /** While a captcha is shown, asks the user for help and waits. True if one was seen. */
    async handleCaptcha(timeout = 10 * 60_000) {
      if (!detectCaptcha()) return false;
      // Cloudflare's "Just a moment…" check usually passes by itself within seconds: give it
      // that time before bringing the tab to the front and notifying the user.
      if (await waitFor(() => !detectCaptcha(), { timeout: 15000, interval: 1000 })) return true;
      this.attention('captcha');
      await waitFor(() => !detectCaptcha(), { timeout, interval: 1500 });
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
