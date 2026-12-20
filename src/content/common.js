// Shared helpers for the store content scripts.
// A content script only does something in a tab that the extension itself
// opened for a claim task. In every other tab it asks once and then exits.
(() => {
  if (globalThis.FGC) return;
  const api = globalThis.browser ?? globalThis.chrome;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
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

  /** Visible elements matching `selector` whose text matches `re`. */
  function byText(selector, re, root = document) {
    return [...root.querySelectorAll(selector)].filter(
      (el) => visible(el) && re.test(text(el) || el.getAttribute('aria-label') || el.value || '')
    );
  }

  const isDisabled = (el) =>
    el.disabled || el.getAttribute('aria-disabled') === 'true' || el.classList.contains('disabled');

  function click(el) {
    try {
      el.scrollIntoView({ block: 'center' });
    } catch {}
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  function detectCaptcha() {
    const frames = [...document.querySelectorAll('iframe')].filter(visible);
    if (
      frames.some((f) =>
        /hcaptcha|recaptcha|arkoselabs|funcaptcha|challenges\.cloudflare|captcha/i.test(f.src || f.title || '')
      )
    )
      return true;
    if (document.querySelector('#challenge-form, .cf-turnstile, #cf-challenge-running, #px-captcha'))
      return true;
    return /verify (that )?you('| a)re (a )?human|complete the security check|i'm not a robot/i.test(
      text(document.body).slice(0, 4000)
    );
  }

  const send = (msg) => api.runtime.sendMessage(msg).catch(() => null);

  let currentTask = null;
  let lastAttention = 0;

  const FGC = {
    api,
    sleep,
    visible,
    text,
    waitFor,
    byText,
    click,
    isDisabled,
    detectCaptcha,
    get task() {
      return currentTask;
    },
    log(msg) {
      return send({ type: 'fgc:log', taskId: currentTask?.id, store: currentTask?.store, msg });
    },
    attention(reason = 'captcha') {
      if (Date.now() - lastAttention < 15000) return;
      lastAttention = Date.now();
      return send({ type: 'fgc:attention', taskId: currentTask?.id, reason });
    },
    result(result) {
      return send({ type: 'fgc:result', taskId: currentTask?.id, result });
    },
    /** Waits while a captcha is on screen (asking the user for help). Returns true if one was seen. */
    async handleCaptcha(timeout = 5 * 60_000) {
      if (!detectCaptcha()) return false;
      this.attention('captcha');
      await waitFor(() => !detectCaptcha(), { timeout, interval: 1500 });
      return true;
    },
    /**
     * Registers the store handler. `handler(task)` runs only in claim tabs and
     * returns a result object ({status, ...}) or null to stay silent (e.g. a
     * page that is about to navigate, or a helper iframe).
     */
    async run(handler) {
      const task = await send({ type: 'fgc:hello', url: location.href, top: window === window.top });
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

  globalThis.FGC = FGC;
})();
