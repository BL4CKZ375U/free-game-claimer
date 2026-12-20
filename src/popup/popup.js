import { STORES, STORE_ORDER, INTERVALS, DEFAULT_SETTINGS, MAX_ATTEMPTS } from '../shared/constants.js';

const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

let state = null;
let filter = 'all';
let permsOk = true;

/* ------------------------------------------------------------ helpers */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

const send = (msg) => api.runtime.sendMessage(msg);
const openTab = (url) => api.tabs.create({ url });

function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function ago(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

function until(ts) {
  const m = Math.round((ts - Date.now()) / 60000);
  if (m <= 1) return 'in a minute';
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  return `in ${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

async function loadState() {
  const s = await api.storage.local.get(null);
  state = {
    settings: {
      ...DEFAULT_SETTINGS,
      ...(s.settings || {}),
      stores: { ...DEFAULT_SETTINGS.stores, ...(s.settings?.stores || {}) },
    },
    games: s.games || {},
    claimed: s.claimed || {},
    attempts: s.attempts || {},
    storeStatus: s.storeStatus || {},
    lastRun: s.lastRun || null,
    running: s.running || null,
    log: s.log || [],
  };
  try {
    permsOk = await api.permissions.contains({ origins: api.runtime.getManifest().host_permissions });
  } catch {
    permsOk = true;
  }
}

/* ------------------------------------------------------------- status */

function itemState(item) {
  const c = state.claimed[item.key];
  if (c) return c.how === 'owned' ? ['In library', 'ok'] : ['Claimed', 'ok'];
  if (item.status === 'owned') return ['In library', 'ok'];
  if (item.status === 'upcoming') return [`Free from ${fmtDate(item.startDate)}`, 'soon'];
  if (item.status === 'filtered') return ['Skipped', 'off'];
  if (item.status === 'external') return ['Manual', 'off'];
  const a = state.attempts[item.key];
  if (a?.status === 'unavailable') return ['Unavailable', 'off'];
  if (a?.status === 'external') return ['Manual', 'off'];
  if (a && a.count >= MAX_ATTEMPTS) return ['Failed', 'bad'];
  if (state.running?.message?.includes(item.title)) return ['Claiming…', 'wait'];
  if (state.storeStatus[item.store]?.status === 'notLoggedIn') return ['Log in needed', 'wait'];
  return [a ? `Retrying (${a.count}/${MAX_ATTEMPTS})` : 'Waiting', 'wait'];
}

function metaLine(item) {
  const parts = [STORES[item.store].name];
  if (item.status === 'upcoming') parts.push(`Free ${fmtDate(item.startDate)} – ${fmtDate(item.endDate)}`);
  else if (item.endDate) parts.push(`Free until ${fmtDate(item.endDate)}`);
  else parts.push('Free to keep');
  if (item.reviews?.total) parts.push(`${item.reviews.positive}% positive`);
  return parts.join(' · ');
}

/* ----------------------------------------------------------- render */

function render() {
  const claimedCount = Object.values(state.claimed).filter((c) => c.how === 'claimed').length;
  $('claimedCount').textContent = `${claimedCount} game${claimedCount === 1 ? '' : 's'} claimed`;
  $('runBtn').disabled = !!state.running;
  $('runBtn').textContent = state.running ? 'Running…' : 'Check now';
  renderBanners();
  renderChips();
  renderGames();
  renderHistory();
  renderStatus();
}

function renderBanners() {
  const box = $('banners');
  box.replaceChildren();
  if (!permsOk) {
    box.append(
      el('div', { class: 'banner' },
        el('span', { text: 'Allow access to the store websites so games can be found and claimed.' }),
        el('button', { text: 'Grant access', onclick: grantAccess })
      )
    );
  }
  for (const s of STORE_ORDER) {
    if (!state.settings.stores[s] || state.storeStatus[s]?.status !== 'notLoggedIn') continue;
    box.append(
      el('div', { class: 'banner' },
        el('span', { text: `You're not logged in to ${STORES[s].name}.` }),
        el('button', { text: 'Log in', onclick: () => openTab(STORES[s].loginUrl) })
      )
    );
  }
}

function grantAccess() {
  // Must be called directly from the click handler (no awaits before it).
  api.permissions
    .request({ origins: api.runtime.getManifest().host_permissions })
    .then(async (granted) => {
      if (granted) {
        permsOk = true;
        await send({ type: 'fgc:permissionsChanged' });
        render();
      }
    });
}

function visibleGames() {
  return STORE_ORDER.filter((s) => state.settings.stores[s]).flatMap((s) => state.games[s] || []);
}

function renderChips() {
  const games = visibleGames();
  const chips = [['all', 'All', games.length]].concat(
    STORE_ORDER.filter((s) => state.settings.stores[s]).map((s) => [
      s,
      STORES[s].short,
      (state.games[s] || []).length,
    ])
  );
  if (!chips.some(([k]) => k === filter)) filter = 'all';
  $('chips').replaceChildren(
    ...chips.map(([key, label, n]) =>
      el('button', {
        class: 'chip',
        'aria-pressed': String(filter === key),
        onclick: () => {
          filter = key;
          renderChips();
          renderGames();
        },
      }, label, el('span', { class: 'n', text: n }))
    )
  );
}

function thumb(src) {
  if (!src) return el('div', { class: 'thumb empty', text: 'No image' });
  const img = el('img', { class: 'thumb', src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(el('div', { class: 'thumb empty', text: 'No image' })));
  return img;
}

function renderGames() {
  const list = $('gameList');
  const order = { wait: 0, bad: 1, soon: 2, ok: 3, off: 4 };
  const games = visibleGames()
    .filter((g) => filter === 'all' || g.store === filter)
    .map((g) => ({ g, st: itemState(g) }))
    .sort((a, b) => order[a.st[1]] - order[b.st[1]]);

  if (!games.length) {
    const never = !state.lastRun;
    list.replaceChildren(
      el('li', { class: 'empty-state' },
        el('strong', { text: never ? 'No checks yet' : 'No giveaways right now' }),
        never ? 'Click "Check now" to look for free games.' : 'Free games will show up here when a store runs a giveaway.'
      )
    );
    return;
  }

  list.replaceChildren(
    ...games.map(({ g, st: [label, kind] }) => {
      const a = state.attempts[g.key];
      const note = g.note || (kind === 'bad' || kind === 'off' ? a?.message : '') || '';
      const canClaim =
        !state.running && !state.claimed[g.key] && g.status === 'available' && (kind === 'bad' || kind === 'wait' || label === 'Unavailable');
      return el('li', { class: 'game', title: g.url, onclick: () => openTab(g.url) },
        thumb(g.image),
        el('div', { class: 'info' },
          el('div', { class: 'title', text: g.title }),
          el('div', { class: 'meta', text: metaLine(g) }),
          g.description ? el('div', { class: 'desc', text: g.description }) : null,
          el('div', { class: 'row-actions' },
            el('span', { class: `badge ${kind}`, text: label }),
            canClaim
              ? el('button', {
                  class: 'mini',
                  text: kind === 'bad' ? 'Retry' : 'Claim now',
                  onclick: (e) => {
                    e.stopPropagation();
                    send({ type: 'fgc:claim', key: g.key });
                  },
                })
              : null,
            note ? el('span', { class: 'note', text: note }) : null
          )
        )
      );
    })
  );
}

function renderHistory() {
  const items = Object.values(state.claimed).sort((a, b) => b.at - a.at);
  $('historyList').replaceChildren(
    ...(items.length
      ? items.map((c) =>
          el('li', { class: 'game', onclick: () => openTab(c.url) },
            thumb(c.image),
            el('div', { class: 'info' },
              el('div', { class: 'title', text: c.title }),
              el('div', { class: 'meta', text: `${STORES[c.store]?.name || c.store} · ${new Date(c.at).toLocaleDateString()}` }),
              el('div', { class: 'row-actions' },
                el('span', { class: 'badge ok', text: c.how === 'owned' ? 'Already owned' : 'Claimed' }),
                c.note ? el('span', { class: 'note', text: c.note }) : null
              )
            )
          )
        )
      : [el('li', { class: 'empty-state' }, el('strong', { text: 'Nothing claimed yet' }), 'Games appear here once they are added to your libraries.')])
  );

  $('logList').replaceChildren(
    ...state.log
      .slice()
      .reverse()
      .map((l) =>
        el('li', { class: l.level === 'error' ? 'error' : '' },
          el('time', { text: new Date(l.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }),
          l.msg
        )
      )
  );
}

async function renderStatus() {
  const box = $('status');
  box.classList.toggle('busy', !!state.running);
  let msg;
  if (state.running) {
    msg = state.running.message || 'Working…';
  } else {
    const parts = [];
    parts.push(state.lastRun ? `Last check ${ago(state.lastRun.at)}` : 'Not checked yet');
    const alarm = await api.alarms.get('fgc-check');
    if (alarm) parts.push(`next ${until(alarm.scheduledTime)}`);
    else if (state.settings.interval === 'startup') parts.push('next at browser start');
    msg = parts.join(' · ');
  }
  box.replaceChildren(el('span', { class: 'dot' }), el('span', { text: msg }));
}

/* ----------------------------------------------------------- settings */

function renderSettings() {
  const s = state.settings;
  $('storeToggles').replaceChildren(
    ...STORE_ORDER.map((key) => {
      const st = state.storeStatus[key];
      const status =
        st?.status === 'notLoggedIn'
          ? el('span', { class: 'store-state bad', text: 'Not logged in' })
          : st?.status === 'error'
            ? el('span', { class: 'store-state bad', text: 'Last check had errors' })
            : st?.status === 'ok'
              ? el('span', { class: 'store-state ok', text: 'Working' })
              : null;
      const input = el('input', { type: 'checkbox', class: 'switch', checked: !!s.stores[key] });
      input.addEventListener('change', () => {
        s.stores[key] = input.checked;
        save();
      });
      return el('label', { class: 'row' },
        el('span', {},
          STORES[key].name,
          el('small', {},
            status,
            status ? ' · ' : null,
            el('a', {
              href: STORES[key].loginUrl,
              text: 'Open site',
              onclick: (e) => {
                e.preventDefault();
                openTab(STORES[key].loginUrl);
              },
            }),
            key === 'prime' ? ' · needs Amazon Prime' : null
          )
        ),
        input
      );
    })
  );

  const interval = $('interval');
  interval.replaceChildren(
    ...Object.entries(INTERVALS).map(([k, v]) => el('option', { value: k, text: v.label, selected: k === s.interval }))
  );
  for (const id of ['runOnStartup', 'autoClaim', 'notifications', 'steamIncludeDlc']) $(id).checked = !!s[id];
  $('tabMode').value = s.tabMode;
  $('steamMinPositive').value = s.steamMinPositive;
  $('steamMinReviews').value = s.steamMinReviews;
  updateMinPosLabel();
}

function updateMinPosLabel() {
  const v = Number($('steamMinPositive').value);
  $('minPosLabel').textContent = v ? `At least ${v}% positive` : 'Off';
}

async function save(intervalChanged = false) {
  await send({ type: 'fgc:saveSettings', settings: state.settings, intervalChanged });
}

function bindSettings() {
  $('interval').addEventListener('change', (e) => {
    state.settings.interval = e.target.value;
    save(true);
  });
  for (const id of ['runOnStartup', 'autoClaim', 'notifications', 'steamIncludeDlc']) {
    $(id).addEventListener('change', (e) => {
      state.settings[id] = e.target.checked;
      save();
    });
  }
  $('tabMode').addEventListener('change', (e) => {
    state.settings.tabMode = e.target.value;
    save();
  });
  $('steamMinPositive').addEventListener('input', updateMinPosLabel);
  $('steamMinPositive').addEventListener('change', (e) => {
    state.settings.steamMinPositive = Number(e.target.value);
    save();
  });
  $('steamMinReviews').addEventListener('change', (e) => {
    state.settings.steamMinReviews = Math.max(0, Number(e.target.value) || 0);
    save();
  });
  $('resetBtn').addEventListener('click', async () => {
    if (confirm('Forget all claimed games, retries and the activity log?')) await send({ type: 'fgc:resetHistory' });
  });
}

/* --------------------------------------------------------------- boot */

function bindTabs() {
  for (const btn of document.querySelectorAll('.tabs button')) {
    btn.addEventListener('click', () => {
      for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b === btn));
      for (const p of document.querySelectorAll('.panel')) p.hidden = p.id !== `tab-${btn.dataset.tab}`;
    });
  }
}

$('runBtn').addEventListener('click', async () => {
  if (!permsOk) return grantAccess();
  $('runBtn').disabled = true;
  await send({ type: 'fgc:runNow' });
});

(async () => {
  bindTabs();
  bindSettings();
  await loadState();
  render();
  renderSettings();

  api.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    await loadState();
    render();
    if (changes.storeStatus) renderSettings();
  });
  setInterval(renderStatus, 30_000);
})();
