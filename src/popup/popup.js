import {
  STORES,
  STORE_ORDER,
  INTERVALS,
  DEFAULT_SETTINGS,
  MAX_ATTEMPTS,
  RETRY_AFTER_MS,
  NEW_TAG_MS,
  OTHER_PLATFORMS,
  PRIME_DESTINATIONS,
  RATE_MAX_ASKS,
  REVIEW_URLS,
  originsFor,
  safeLink,
  safeImage,
  REPO_URL,
  SITE_URL,
} from '../shared/constants.js';
import { IS_FIREFOX } from '../background/storage.js';
import { rateCardDue } from './rate.js';

const api = globalThis.browser ?? globalThis.chrome;
const local = /** @type {FgcStorageArea} */ (api.storage.local);
/** @returns {any} An element of the popup, by id (they are all known to exist). */
const $ = (id) => document.getElementById(id);

let state = null;
let filter = 'all';
let access = {}; // store -> has site access
let historyQuery = '';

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
// Only plain https links are opened (never javascript:, data: or file: URLs from a feed).
const openTab = (url) => {
  const safe = safeLink(url);
  if (safe) api.tabs.create({ url: safe });
};
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');

function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

function until(ts) {
  const m = Math.round((ts - Date.now()) / 60000);
  if (m <= 1) return 'in a minute';
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `in ${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `on ${new Date(ts).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;
}

function mergeSettings(saved = {}) {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    stores: { ...DEFAULT_SETTINGS.stores, ...(saved.stores || {}) },
    primeDestinations: { ...DEFAULT_SETTINGS.primeDestinations, ...(saved.primeDestinations || {}) },
    otherPlatforms: { ...DEFAULT_SETTINGS.otherPlatforms, ...(saved.otherPlatforms || {}) },
  };
}

async function loadState() {
  const s = await local.get(null);
  state = {
    // The same object every time: the Settings tab's switches hold on to it, and it isn't
    // drawn again for every reload (a check reloads often). Otherwise their changes are lost.
    settings: Object.assign(state?.settings || {}, mergeSettings(s.settings)),
    games: s.games || {},
    claimed: s.claimed || {},
    attempts: s.attempts || {},
    storeStatus: s.storeStatus || {},
    ignored: s.ignored || {},
    codes: s.codes || [],
    lastRun: s.lastRun || null,
    running: s.running || null,
    autoClaimAsk: s.autoClaimAsk || {},
    whatsNew: s.whatsNew || null,
    rateAsk: s.rateAsk || {},
    log: s.log || [],
  };
  for (const store of STORE_ORDER) {
    try {
      access[store] = await api.permissions.contains({ origins: originsFor(store) });
    } catch {
      access[store] = true;
    }
  }
}

const save = (intervalChanged = false) =>
  send({ type: 'fgc:saveSettings', settings: state.settings, intervalChanged });

/** Stores that are switched on but have no site access yet. */
const missingAccess = () => STORE_ORDER.filter((s) => state.settings.stores[s] && !access[s]);

/**
 * Asks for site access for several stores in ONE browser prompt. The popup closes
 * while the prompt is open, so asking once for all of them saves reopening it per store.
 * Must run straight from a click (no await before it).
 */
function requestAccess(stores) {
  const origins = [...new Set(stores.flatMap((s) => originsFor(s)))];
  return api.permissions.request({ origins }).then((granted) => {
    for (const s of stores) if (granted) access[s] = true;
    send({ type: 'fgc:refreshBadge' });
    return granted;
  });
}

/** One "Allow" for every store still waiting for access. */
function allowBox(cls) {
  const missing = missingAccess();
  if (!missing.length) return null;
  const names = missing.map((s) => STORES[s].short);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  return el('div', { class: cls },
    el('span', { text: `${list} ${missing.length > 1 ? 'need' : 'needs'} access to ${missing.length > 1 ? 'their websites' : 'its website'}.` }),
    el('button', {
      text: missing.length > 1 ? 'Allow all' : 'Allow',
      title: 'One browser prompt for all of them',
      onclick: () => requestAccess(missing).then(() => { render(); renderSettings(); }),
    })
  );
}

/* ------------------------------------------------- claim automatically? */

let askNote = ''; // what was chosen, shown until the popup closes

/**
 * After a check leaves free games waiting while automatic claiming is off, ask once
 * whether to turn it on. Asked at that moment (not at install), with the count, the
 * safety facts, and an easy way to say no.
 */
function autoClaimCard() {
  if (askNote) return el('div', { class: 'banner info', role: 'status' }, el('span', { text: askNote }));
  const pending = state.autoClaimAsk?.pending;
  if (state.settings.autoClaim || !pending || state.running) return null;
  const n = toDo(visibleGames()).filter((g) => g.status === 'available' && !g.regionLocked && !STORES[g.store]?.notifyOnly && !state.ignored[g.key]).length;
  if (!n) return null;
  const answer = async (a, note) => {
    askNote = note;
    if (a === 'on') state.settings.autoClaim = true;
    await send({ type: 'fgc:autoClaimAnswer', answer: a });
    renderBanners();
  };
  return el('section', { class: 'ask', role: 'region', 'aria-labelledby': 'askTitle' },
    el('h3', { id: 'askTitle', text: 'Claim free games automatically?' }),
    el('p', {
      text: `${n} free game${n > 1 ? 's are' : ' is'} waiting. With this on, every check claims free games into your own accounts, one at a time. A checkout that asks for money is never confirmed.`,
    }),
    el('div', { class: 'ask-actions' },
      el('button', { class: 'run', text: 'Turn on and claim now', onclick: () => answer('on', 'Automatic claiming is on. You can turn it off in Settings.') }),
      el('button', { class: 'ghost', text: 'Not now', title: 'Ask again in a few days', onclick: () => answer('later', "OK, I'll ask again in a few days. Claim single games with their Claim button.") }),
      el('button', { class: 'link', text: "Don't ask again", onclick: () => answer('never', 'OK, I won\'t ask again. "Claim automatically" is in Settings → Schedule.') })
    )
  );
}

/* ------------------------------------------------------------ rate us */

const REVIEW_URL = IS_FIREFOX ? REVIEW_URLS.firefox : REVIEW_URLS.chrome;
let rateNote = ''; // what was chosen, shown until the popup closes

/** A store that needs you or had errors, or a claim that failed and isn't done yet. */
function somethingWrong() {
  if (missingAccess().length) return true;
  if (enabledStores().some((s) => ['notLoggedIn', 'noPrime', 'error'].includes(state.storeStatus[s]?.status))) return true;
  return visibleGames().some((g) => {
    const a = state.attempts[g.key];
    // These three are the store's answer, not a failure.
    return a && !['unavailable', 'external', 'notFree'].includes(a.status) && !state.claimed[g.key] && !state.ignored[g.key];
  });
}

/**
 * Asks for a store review, rarely and only when all is well (see rateCardDue). Everyone
 * gets the same neutral question and the same link: the stores forbid steering ratings.
 */
function rateCard() {
  if (rateNote) return el('div', { class: 'banner info', role: 'status' }, el('span', { text: rateNote }));
  const clear = !state.running && !somethingWrong();
  if (!rateCardDue({ url: REVIEW_URL, claimed: state.claimed, ask: state.rateAsk, clear, now: Date.now() })) return null;
  const answer = (a, note) => {
    rateNote = note;
    send({ type: 'fgc:rateAnswer', answer: a }); // before the new tab, which can close the popup
    if (a === 'rate') openTab(REVIEW_URL);
    renderBanners();
  };
  const lastAsk = (state.rateAsk.asked || 0) + 1 >= RATE_MAX_ASKS;
  return el('section', { class: 'ask', role: 'region', 'aria-labelledby': 'rateTitle' },
    el('h3', { id: 'rateTitle', text: 'Rate Free Game Claimer?' }),
    el('p', { text: "An honest review helps other people decide whether to use it. This opens the browser store's review page in a new tab." }),
    el('div', { class: 'ask-actions' },
      el('button', { class: 'run', text: 'Rate it', onclick: () => answer('rate', 'The review page is open in a new tab.') }),
      el('button', {
        class: 'ghost',
        text: 'Not now',
        title: lastAsk ? "You won't be asked again" : 'Ask once more in 60 days',
        onclick: () => answer('later', lastAsk ? "OK, I won't ask again." : "OK, I'll ask once more in 60 days."),
      }),
      el('button', { class: 'link', text: "Don't ask again", onclick: () => answer('never', "OK, I won't ask again.") })
    )
  );
}

/* ------------------------------------------------------------- status */

function itemState(item) {
  const c = state.claimed[item.key];
  if (c) return c.how === 'owned' ? ['In library', 'ok'] : ['Claimed', 'ok'];
  if (item.status === 'owned') return ['In library', 'ok'];
  if (item.status === 'upcoming') return [`Free from ${fmtDate(item.startDate)}`, 'soon'];
  if (item.status === 'filtered') return ['Skipped', 'off'];
  if (item.status === 'manual') return ['Claim on the store', 'soon'];
  if (state.ignored[item.key]) return ['Ignored', 'off'];
  const a = state.attempts[item.key];
  if (a?.status === 'unavailable') return ['Not available', 'off'];
  if (item.regionLocked) return ['Not available', 'off'];
  if (a?.status === 'notFree') return ['Not free for you', 'off'];
  if (a?.status === 'external') return ['Claim on the store', 'soon'];
  if (a?.status === 'linkRequired') return ['Link account', 'wait'];
  if (item.store === 'prime' && !state.settings.primeDestinations[item.destination || 'aga']) return ['Not selected', 'off'];
  if (a && a.count >= MAX_ATTEMPTS && Date.now() - a.at < RETRY_AFTER_MS) return ['Failed', 'bad'];
  if (state.running?.message?.includes(item.title)) return ['Claiming…', 'wait'];
  if (state.storeStatus[item.store]?.status === 'notLoggedIn') return ['Log in needed', 'wait'];
  if (!state.settings.autoClaim) return ['Not claimed', 'wait'];
  return [a ? `Retrying (${a.count}/${MAX_ATTEMPTS})` : 'Waiting', 'wait'];
}

function metaLine(item) {
  const parts = [STORES[item.store].name];
  if (item.status === 'upcoming') parts.push(`Free ${fmtDate(item.startDate)} – ${fmtDate(item.endDate)}`);
  else if (item.endDate) parts.push(`Free until ${fmtDate(item.endDate)}`);
  else if (item.status !== 'manual') parts.push('Free to keep');
  if (item.destination && PRIME_DESTINATIONS[item.destination]) parts.push(PRIME_DESTINATIONS[item.destination]);
  if (item.reviews?.total) parts.push(`${item.reviews.positive}% positive`);
  return parts.join(' · ');
}

/* ----------------------------------------------------------- render */

function render() {
  const claimedCount = Object.values(state.claimed).filter((c) => c.how === 'claimed').length;
  $('claimedCount').textContent = `${claimedCount} game${claimedCount === 1 ? '' : 's'} claimed`;
  $('runBtn').disabled = !!state.running;
  $('runBtn').textContent = state.running ? 'Running…' : 'Check now';
  $('runBtn').title = state.settings.autoClaim ? "Check all stores now and claim what's free" : 'Check all stores now (games are only listed)';
  renderBanners();
  renderChips();
  renderCodes();
  renderGames();
  renderHistory();
  renderStatus();
}

function renderBanners() {
  const box = $('banners');
  box.replaceChildren();
  if (!state.settings.welcomeDone) {
    box.append(
      el('div', { class: 'banner info' },
        el('span', {},
          el('strong', { text: 'Welcome! ' }),
          'Log in to your stores in this browser, then switch them on in Settings and click "Allow all" once. The first check runs 10 minutes after install, or click "Check now". Games are listed first, and you choose whether to claim them automatically.'
        ),
        el('button', {
          text: 'Got it',
          onclick: () => {
            state.settings.welcomeDone = true;
            save();
            renderBanners();
          },
        })
      )
    );
  }
  const allow = allowBox('banner');
  if (allow) box.append(allow);
  const ask = autoClaimCard();
  if (ask) box.append(ask);
  else if (state.whatsNew?.version) {
    // One card at a time: "What's new" waits while the auto-claim question is showing.
    box.append(
      el('div', { class: 'banner info' },
        el('span', { text: `Updated to ${state.whatsNew.version}.` }),
        el('button', { text: "What's new", onclick: () => { openTab(`${SITE_URL}changelog/`); send({ type: 'fgc:dismissWhatsNew' }); } }),
        el('button', { class: 'ghosty', text: 'Dismiss', 'aria-label': "Dismiss the What's new note", onclick: () => send({ type: 'fgc:dismissWhatsNew' }) })
      )
    );
  }
  for (const s of STORE_ORDER) {
    if (!state.settings.stores[s] || !access[s]) continue;
    const st = state.storeStatus[s]?.status;
    if (st === 'notLoggedIn') {
      box.append(
        el('div', { class: 'banner' },
          el('span', { text: `You're not logged in to ${STORES[s].name}.` }),
          el('button', { text: 'Log in', onclick: () => openTab(STORES[s].loginUrl) }),
          el('button', {
            text: "I've logged in, continue",
            title: `Check ${STORES[s].name} again now (or right after the current check)`,
            onclick: async (e) => {
              const b = e.currentTarget;
              b.disabled = true;
              const r = await send({ type: 'fgc:loggedIn', store: s });
              b.textContent = r?.queued ? 'Queued for the end of this check' : r?.ok ? 'Checking…' : 'Could not start';
            },
          })
        )
      );
    } else if (st === 'noPrime') {
      box.append(el('div', { class: 'banner' }, el('span', { text: 'Your Amazon account has no Prime membership, so Prime Gaming offers can\'t be claimed.' })));
    }
  }
  // Last and least: only when no other card or banner is showing.
  if (!box.childElementCount) {
    const rate = rateCard();
    if (rate) box.append(rate);
  }
}

function enabledStores() {
  return STORE_ORDER.filter((s) => state.settings.stores[s]);
}

function visibleGames() {
  return enabledStores().flatMap((s) => state.games[s] || []);
}

/**
 * Claimed, or already in your library: shown under "Done", not "Free now". A game
 * claimed during the check that's still running stays where it is until the check
 * ends, so the list doesn't jump while you watch.
 */
function isDone(g) {
  const c = state.claimed[g.key];
  if (!c && g.status !== 'owned') return false;
  if (c && state.running && c.at >= (state.running.startedAt || 0)) return false;
  return true;
}

/** Games that still need something: what the chips count. */
const toDo = (list) => list.filter((g) => !isDone(g));

function renderChips() {
  /** @type {[string, string, number][]} */
  const chips = [
    ['all', 'All', toDo(visibleGames()).length],
    ...enabledStores().map((s) => /** @type {[string, string, number]} */ ([s, STORES[s].short, toDo(state.games[s] || []).length])),
  ];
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

function renderCodes() {
  const open = state.codes.filter((c) => !c.redeemed);
  const box = $('codesBox');
  if (!open.length) return box.replaceChildren();
  box.replaceChildren(
    el('div', { class: 'codes' },
      el('h3', { text: `Codes to redeem (${open.length})` }),
      ...open.map((c) =>
        el('div', { class: 'code-row' },
          el('div', { class: 'code-info' },
            el('div', { class: 'title', text: c.title }),
            el('div', { class: 'meta', text: `Redeem on ${c.destinationName || 'the store'}` }),
            el('code', { text: c.code })
          ),
          el('div', { class: 'code-actions' },
            el('button', {
              class: 'mini',
              text: 'Copy',
              onclick: async (e) => {
                await navigator.clipboard.writeText(c.code);
                e.target.textContent = 'Copied';
              },
            }),
            c.destination === 'gog' && access.gog
              ? el('button', { class: 'mini', text: 'Redeem', onclick: () => send({ type: 'fgc:redeemCode', code: c.code }) })
              : el('button', { class: 'mini', text: 'Open', onclick: () => openTab(c.url) }),
            el('button', {
              class: 'mini',
              text: 'Done',
              title: 'Mark as redeemed',
              onclick: async () => {
                const { codes = [] } = await local.get('codes');
                const entry = codes.find((x) => x.code === c.code);
                if (entry) entry.redeemed = true;
                await local.set({ codes });
                send({ type: 'fgc:refreshBadge' });
              },
            })
          )
        )
      )
    )
  );
}

function thumb(url) {
  const src = safeImage(url);
  if (!src) return el('div', { class: 'thumb empty', text: 'No image' });
  const img = el('img', { class: 'thumb', src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(el('div', { class: 'thumb empty', text: 'No image' })));
  return img;
}

async function setIgnored(key, on) {
  const { ignored = {} } = await local.get('ignored');
  if (on) ignored[key] = Date.now();
  else delete ignored[key];
  await local.set({ ignored });
  send({ type: 'fgc:refreshBadge' });
}

function gameCard(g) {
  const [label, kind] = itemState(g);
  const a = state.attempts[g.key];
  const isIgnored = !!state.ignored[g.key];
  const note = g.note || (['bad', 'off', 'wait'].includes(kind) && a?.message ? a.message : '');
  const canClaim =
    !state.running && !state.claimed[g.key] && !isIgnored && g.status === 'available' && !STORES[g.store].notifyOnly;
  const isNew = g.firstSeen && Date.now() - g.firstSeen < NEW_TAG_MS && !state.claimed[g.key] && kind !== 'ok';

  return el('li', { class: `game${isIgnored ? ' dim' : ''}`, title: g.url, onclick: () => openTab(g.url) },
    thumb(g.image),
    el('div', { class: 'info' },
      el('div', { class: 'title-row' },
        el('div', { class: 'title', text: g.title }),
        isNew ? el('span', { class: 'new', text: 'New' }) : null
      ),
      el('div', { class: 'meta', text: metaLine(g) }),
      g.description ? el('div', { class: 'desc', text: g.description }) : null,
      el('div', { class: 'row-actions' },
        el('span', { class: `badge ${kind}`, text: label }),
        canClaim
          ? el('button', {
              class: 'mini',
              text: kind === 'bad' ? 'Retry' : kind === 'off' && (a || g.regionLocked) ? 'Try anyway' : 'Claim now',
              onclick: (e) => {
                e.stopPropagation();
                send({ type: 'fgc:claim', key: g.key });
              },
            })
          : null,
        g.status === 'available' && !state.claimed[g.key]
          ? el('button', {
              class: 'mini ghosty',
              text: isIgnored ? 'Unignore' : 'Ignore',
              title: isIgnored ? 'Claim this game again' : 'Never claim this game',
              onclick: (e) => {
                e.stopPropagation();
                setIgnored(g.key, !isIgnored);
              },
            })
          : null,
        note ? el('span', { class: 'note', text: note }) : null
      )
    )
  );
}

function renderGames() {
  const box = $('gameSections');
  const games = visibleGames().filter((g) => filter === 'all' || g.store === filter);

  if (!games.length) {
    const never = !state.lastRun;
    box.replaceChildren(
      el('div', { class: 'empty-state' },
        el('strong', { text: never ? 'No checks yet' : 'No giveaways right now' }),
        never ? 'Click "Check now" to look for free games.' : 'Free games show up here when a store runs a giveaway.'
      )
    );
    return;
  }

  const groups = { now: [], upcoming: [], other: [], done: [], ignored: [] };
  for (const g of games) {
    const [, kind] = itemState(g);
    if (isDone(g)) groups.done.push(g);
    else if (state.ignored[g.key]) groups.ignored.push(g);
    else if (g.status === 'upcoming') groups.upcoming.push(g);
    else if (g.status === 'manual') groups.other.push(g);
    else groups.now.push([g, kind]);
  }
  const order = { wait: 0, bad: 1, soon: 2, ok: 3, off: 4 };
  groups.now = groups.now.sort((a, b) => order[a[1]] - order[b[1]]).map(([g]) => g);

  const section = (title, list, { collapsed = false } = {}) => {
    if (!list.length) return null;
    const ul = el('ul', { class: 'list' }, ...list.map(gameCard));
    if (collapsed) return el('details', { class: 'group' }, el('summary', { text: `${title} (${list.length})` }), ul);
    return el('div', { class: 'group' }, el('h3', { text: `${title} (${list.length})` }), ul);
  };
  // Newest claim first.
  groups.done.sort((a, b) => (state.claimed[b.key]?.at || 0) - (state.claimed[a.key]?.at || 0));
  const caughtUp = !groups.now.length && groups.done.length
    ? el('div', { class: 'caught-up', text: `All caught up: ${groups.done.length === 1 ? 'the free game is' : `all ${groups.done.length} free games are`} in your library.` })
    : null;
  box.replaceChildren(
    ...[
      caughtUp,
      section('Free now', groups.now),
      section('Upcoming', groups.upcoming),
      section('On other stores', groups.other),
      section('Done', groups.done, { collapsed: true }),
      section('Ignored', groups.ignored, { collapsed: true }),
    ].filter(Boolean)
  );
}

function claimedList() {
  const q = historyQuery.trim().toLowerCase();
  return Object.values(state.claimed)
    .filter((c) => !q || c.title.toLowerCase().includes(q) || (STORES[c.store]?.name || '').toLowerCase().includes(q))
    .sort((a, b) => b.at - a.at);
}

function renderHistory() {
  const items = claimedList();
  const all = Object.values(state.claimed);
  const byStore = STORE_ORDER.map((s) => [s, all.filter((c) => c.store === s && c.how === 'claimed').length]).filter(([, n]) => n);
  $('historySummary').textContent = byStore.length
    ? byStore.map(([s, n]) => `${STORES[s].short} ${n}`).join(' · ')
    : '';

  // Grouped by month.
  const months = new Map();
  for (const c of items) {
    const m = new Date(c.at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (!months.has(m)) months.set(m, []);
    months.get(m).push(c);
  }
  $('historyList').replaceChildren(
    ...(items.length
      ? [...months].flatMap(([month, list]) => [
          el('li', { class: 'month', text: month }),
          ...list.map((c) =>
            el('li', { class: 'game', onclick: () => openTab(c.url) },
              thumb(c.image),
              el('div', { class: 'info' },
                el('div', { class: 'title', text: c.title }),
                el('div', { class: 'meta', text: `${STORES[c.store]?.name || c.store} · ${new Date(c.at).toLocaleDateString()}` }),
                el('div', { class: 'row-actions' },
                  el('span', { class: 'badge ok', text: c.how === 'owned' ? 'Already owned' : 'Claimed' }),
                  c.verified === true ? el('span', { class: 'note', text: '✓ Checked in your library' }) : null,
                  c.note ? el('span', { class: 'note', text: c.note }) : null
                )
              )
            )
          ),
        ])
      : [el('li', { class: 'empty-state' }, el('strong', { text: historyQuery ? 'No matches' : 'Nothing claimed yet' }), historyQuery ? '' : 'Games appear here once they are added to your libraries.')])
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
    const left = state.running.waitUntil ? Math.ceil((state.running.waitUntil - Date.now()) / 1000) : null;
    msg = left !== null && left > 0 && state.running.waitFor
      ? `Waiting ${left} s before ${state.running.waitFor}…`
      : state.running.message || 'Working…';
  } else {
    const parts = [state.lastRun ? `Last check ${ago(state.lastRun.at)}` : 'Not checked yet'];
    const alarms = await api.alarms.getAll();
    const next = alarms.filter((a) => a.name.startsWith('fgc-')).sort((a, b) => a.scheduledTime - b.scheduledTime)[0];
    if (next) parts.push(`next ${until(next.scheduledTime)}`);
    else if (state.settings.interval === 'startup') parts.push('next at browser start');
    else if (state.settings.interval === 'manual') parts.push('automatic checks off');
    msg = parts.join(' · ');
  }
  box.replaceChildren(el('span', { class: 'dot' }), el('span', { text: msg }));
}

/* ----------------------------------------------------------- settings */

function toggle(labelText, hint, checked, onChange) {
  const input = el('input', { type: 'checkbox', class: 'switch', checked: !!checked });
  input.addEventListener('change', () => onChange(input.checked, input));
  return el('label', { class: 'row' }, el('span', {}, labelText, hint ? el('small', { text: hint }) : null), input);
}

function subGroup(...rows) {
  return el('div', { class: 'sub-options' }, ...rows);
}

function storeOptions(key) {
  const s = state.settings;
  const flag = (k, label, hint) => toggle(label, hint, s[k], (v) => { s[k] = v; save(); });
  switch (key) {
    case 'epic':
      return subGroup(
        flag('epicSales', 'Also claim 100%-off sales', 'Paid games a publisher made free for a while'),
        flag('epicMobileAndroid', 'Weekly Android game', 'Added to your Epic account for the mobile store'),
        flag('epicMobileIos', 'Weekly iOS game', 'EU only'),
        flag('epicPace', 'Pause 30–90 s between Epic claims', 'Fewer security checks')
      );
    case 'steam': {
      const range = el('input', { type: 'range', min: '0', max: '95', step: '5', value: s.steamMinPositive });
      const lab = el('small', { text: s.steamMinPositive ? `At least ${s.steamMinPositive}% positive` : 'Off' });
      range.addEventListener('input', () => (lab.textContent = Number(range.value) ? `At least ${range.value}% positive` : 'Off'));
      range.addEventListener('change', () => { s.steamMinPositive = Number(range.value); save(); });
      const num = el('input', { type: 'number', min: '0', step: '10', class: 'num', value: s.steamMinReviews });
      num.addEventListener('change', () => { s.steamMinReviews = Math.max(0, Number(num.value) || 0); save(); });
      return subGroup(
        el('label', { class: 'row' }, el('span', {}, 'Minimum positive reviews', lab), range),
        el('label', { class: 'row' }, el('span', {}, 'Minimum number of reviews'), num),
        flag('steamSkipMature', 'Skip games with nudity or sexual content'),
        flag('steamSkipAi', 'Skip games that use generative AI', "Based on the developer's disclosure"),
        flag('steamIncludeDlc', 'Include DLC & soundtracks')
      );
    }
    case 'gog':
      return subGroup(flag('gogUnsubscribe', 'Turn off GOG marketing emails after a claim', 'Claiming a giveaway subscribes you to them'));
    case 'fab':
      return subGroup(
        flag(
          'fabAcceptEula',
          "Accept Fab's licence agreement for me",
          'Fab asks once per account. When on, the extension ticks the box and accepts it; when off, it waits for you to do it.'
        )
      );
    case 'prime':
      return subGroup(
        el('p', { class: 'sub', text: 'Claim offers that go to:' }),
        ...Object.entries(PRIME_DESTINATIONS).map(([k, name]) =>
          toggle(name, k === 'aga' ? 'Claimed in place' : k === 'epic' ? 'Needs your Epic account linked on Amazon' : 'Gives a code to redeem', s.primeDestinations[k], (v) => {
            s.primeDestinations[k] = v;
            save();
          })
        ),
        flag('primeRedeemGog', 'Redeem GOG codes automatically', 'Needs the GOG store switched on')
      );
    case 'other':
      return subGroup(
        ...Object.entries(OTHER_PLATFORMS).map(([k, name]) =>
          toggle(name, null, s.otherPlatforms[k], (v) => {
            s.otherPlatforms[k] = v;
            save();
          })
        )
      );
    default:
      return null;
  }
}

/** Asks before a store that forbids automation is switched on. Esc and Cancel mean no. */
function confirmRisk(key) {
  return new Promise((resolve) => {
    const dialog = /** @type {HTMLDialogElement} */ (el('dialog', { class: 'risk', 'aria-labelledby': 'riskTitle', 'aria-describedby': 'riskText' },
      el('h2', { id: 'riskTitle', text: `Turn on ${STORES[key].name}?` }),
      el('p', { id: 'riskText', text: STORES[key].risk }),
      el('div', { class: 'risk-buttons' },
        el('button', { class: 'ghost', autofocus: true, text: 'Cancel', onclick: () => dialog.close() }),
        el('button', { class: 'risk-allow', text: 'Allow anyway', onclick: () => dialog.close('allow') })
      )
    ));
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'allow');
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

function renderSettings() {
  const s = state.settings;
  const statusText = (key) => {
    const st = state.storeStatus[key];
    if (!s.stores[key]) return null;
    if (!access[key]) return el('span', { class: 'store-state bad', text: 'Needs site access' });
    if (st?.status === 'notLoggedIn') return el('span', { class: 'store-state bad', text: 'Not logged in' });
    if (st?.status === 'noPrime') return el('span', { class: 'store-state bad', text: 'No Prime membership' });
    if (st?.status === 'error') return el('span', { class: 'store-state bad', text: 'Last check had errors' });
    if (st?.status === 'ok') return el('span', { class: 'store-state ok', text: 'Working' });
    return null;
  };

  const storeRows = STORE_ORDER.map((key) => {
    const input = el('input', { type: 'checkbox', class: 'switch', checked: !!s.stores[key] });
    // Switching a store on doesn't ask for site access straight away: the browser's
    // prompt closes the popup. Pick all your stores, then "Allow all" asks once.
    input.addEventListener('change', async () => {
      if (input.checked && STORES[key].risk) {
        input.checked = false; // stays off until the user accepts the risk
        if (!(await confirmRisk(key))) return;
        state.settings.stores[key] = true; // the settings may have been reloaded meanwhile
      } else {
        s.stores[key] = input.checked;
      }
      save().then(renderSettings);
    });
    const st = statusText(key);
    const row = el('label', { class: 'row' },
      el('span', {},
        STORES[key].name,
        el('small', {},
          st,
          st ? ' · ' : null,
          el('a', { href: STORES[key].loginUrl, text: 'Open site', onclick: (e) => { e.preventDefault(); openTab(STORES[key].loginUrl); } }),
          STORES[key].note ? ` · ${STORES[key].note}` : null
        )
      ),
      input
    );
    return el('div', { class: 'store-block' }, row, s.stores[key] ? storeOptions(key) : null);
  });

  const interval = el('select', { id: 'interval' },
    ...Object.entries(INTERVALS).map(([k, v]) => el('option', { value: k, text: v.label, selected: k === s.interval }))
  );
  interval.addEventListener('change', () => { s.interval = interval.value; save(true).then(renderSettings); });
  const hour = el('select', {},
    ...Array.from({ length: 24 }, (_, h) =>
      el('option', { value: String(h), selected: h === Number(s.dailyHour), text: new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) })
    )
  );
  hour.addEventListener('change', () => { s.dailyHour = Number(hour.value); save(true); });
  const tabMode = el('select', {},
    el('option', { value: 'tab', text: 'a background tab', selected: s.tabMode === 'tab' }),
    el('option', { value: 'window', text: 'a minimized window', selected: s.tabMode === 'window' })
  );
  tabMode.addEventListener('change', () => { s.tabMode = tabMode.value; save(); });

  $('settingsRoot').replaceChildren(
    el('h2', { text: 'Schedule' }),
    el('div', { class: 'group-box' },
      el('label', { class: 'row' }, el('span', {}, 'Check for giveaways'), interval),
      s.interval === 'daily' ? el('label', { class: 'row' }, el('span', {}, 'At'), hour) : null,
      s.interval !== 'manual' && s.interval !== 'startup'
        ? toggle('Also check when the browser starts', null, s.runOnStartup, (v) => { s.runOnStartup = v; save(); })
        : null,
      toggle('Claim automatically', "Each check claims free games into your accounts. Off: games are only listed, and each has a Claim button", s.autoClaim, (v) => { s.autoClaim = v; save(); }),
      el('label', { class: 'row' }, el('span', {}, 'Open claim pages in'), tabMode)
    ),

    el('h2', { text: 'Notifications' }),
    el('div', { class: 'group-box' },
      toggle('When games are claimed', 'Also for codes to redeem', s.notifyClaimed, (v) => { s.notifyClaimed = v; save(); }),
      toggle('When new free games appear', 'Handy when claiming automatically is off, and for Other stores', s.notifyNew, (v) => { s.notifyNew = v; save(); }),
      el('div', { class: 'row' },
        el('span', {}, 'Logins, security checks and codes are always notified', el('small', { id: 'testNotifyNote', role: 'status' })),
        el('button', {
          class: 'ghost',
          text: 'Send a test',
          onclick: async () => {
            const r = await send({ type: 'fgc:testNotify' });
            $('testNotifyNote').textContent = r?.ok
              ? "Sent. Nothing appeared? Your system has notifications from this browser turned off (Windows: Settings → System → Notifications; macOS: System Settings → Notifications), or Do Not Disturb is on."
              : `The browser refused: ${r?.error || 'notifications are blocked'}.`;
          },
        })
      )
    ),

    el('h2', { text: 'Stores' }),
    el('div', { class: 'group-box' }, ...storeRows),

    el('h2', { text: 'Data' }),
    el('div', { class: 'group-box' },
      el('div', { class: 'row' },
        el('span', {}, 'Forget claimed games, retries and the activity log', el('small', { text: 'Codes to redeem are kept. Nothing is removed from your store libraries' })),
        el('button', {
          class: 'ghost danger',
          text: 'Reset',
          onclick: async () => {
            if (confirm('Forget all claimed games, retries and the activity log?')) await send({ type: 'fgc:resetHistory' });
          },
        })
      )
    ),
    el('p', { class: 'fine', text: `Version ${api.runtime.getManifest().version_name || api.runtime.getManifest().version}` }),
    el('p', { class: 'fine', text: 'Private by design: everything stays in this browser. No data is ever sent to the developer or anyone else (no analytics, no server). It has no cookie permission and cannot see your passwords or login cookies. It talks only to the store websites (plus gamerpower.com for "Other stores"), and scripts store pages only in tabs it opens itself.' })
  );
}

/* --------------------------------------------------- export & diagnostics */

function exportCsv() {
  const rows = [['Title', 'Store', 'Status', 'Date', 'URL', 'Note']];
  for (const c of claimedList()) {
    rows.push([c.title, STORES[c.store]?.name || c.store, c.how === 'owned' ? 'Already owned' : 'Claimed', new Date(c.at).toISOString(), c.url, c.note || '']);
  }
  // Quote every cell, and defuse cells a spreadsheet would run as a formula
  // (a game title from a feed could start with =, +, - or @).
  const cell = (v) => {
    let t = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const csv = rows.map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  const a = el('a', { href: url, download: `free-game-claimer-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// Diagnostics only ever go to your clipboard: nothing is sent anywhere, and you
// decide whether to paste them into a bug report.
const scrub = (line) =>
  String(line)
    .replace(/\b[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){2,5}\b/g, '[code removed]') // game keys
    .replace(/([?&][^=\s&]+=)[^\s&]+/g, '$1…'); // query strings in URLs

async function copyDiagnostics() {
  const m = api.runtime.getManifest();
  const settings = state.settings;
  const lines = [
    `Free Game Claimer ${m.version_name || m.version}`,
    `Browser: ${navigator.userAgent}`,
    `Settings: ${JSON.stringify(settings)}`,
    `Site access: ${JSON.stringify(access)}`,
    `Store status: ${scrub(JSON.stringify(state.storeStatus))}`,
    'Recent log:',
    ...state.log.slice(-60).map((l) => `${new Date(l.at).toISOString()} ${l.level === 'error' ? 'ERR ' : ''}${scrub(l.msg)}`),
  ];
  await navigator.clipboard.writeText(lines.join('\n'));
  $('copyDiagNote').textContent = 'Copied to your clipboard only. No cookies, logins, account details or codes are included.';
}

/**
 * "Report a problem": copies the diagnostics, then opens GitHub's empty problem-report
 * form for you to paste them into. Nothing is put in the link: what you post, and
 * whether you post it, stays your choice.
 */
async function reportProblem() {
  let copied = true;
  try {
    await copyDiagnostics();
  } catch {
    copied = false; // the clipboard can refuse; the form still opens
  }
  openTab(`${REPO_URL}/issues/new?template=problem-report.yml`);
  $('copyDiagNote').textContent = copied
    ? 'Diagnostics copied. Paste them into the form that just opened, and read them before posting: the issue is public.'
    : 'The clipboard was refused. Click Copy diagnostics, then paste into the form that just opened.';
}

/* --------------------------------------------------------------- boot */

function bindTabs() {
  for (const btn of document.querySelectorAll('.tabs button')) {
    btn.addEventListener('click', () => {
      for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b === btn));
      for (const p of document.querySelectorAll('.panel')) /** @type {HTMLElement} */ (p).hidden = p.id !== `tab-${/** @type {HTMLElement} */ (btn).dataset.tab}`;
    });
  }
}

$('runBtn').addEventListener('click', async () => {
  $('runBtn').disabled = true;
  await send({ type: 'fgc:runNow' });
});
$('historySearch').addEventListener('input', (e) => {
  historyQuery = /** @type {HTMLInputElement} */ (e.target).value;
  renderHistory();
});
$('exportBtn').addEventListener('click', exportCsv);
$('copyDiagBtn').addEventListener('click', copyDiagnostics);
$('reportBtn').addEventListener('click', reportProblem);

(async () => {
  bindTabs();
  await loadState();
  render();
  renderSettings();

  let pendingRender = null;
  let settingsDirty = false; // remembered across the debounce: a later 'log' write must not drop it
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.storeStatus || changes.settings) settingsDirty = true;
    clearTimeout(pendingRender);
    pendingRender = setTimeout(async () => {
      await loadState();
      render();
      if (settingsDirty) {
        settingsDirty = false;
        renderSettings();
      }
    }, 150);
  });
  api.permissions.onAdded?.addListener(async () => {
    await loadState();
    render();
    renderSettings();
  });
  // Every second while a pause is counting down, otherwise every 30 s.
  let lastStatus = 0;
  setInterval(() => {
    if (state.running?.waitUntil > Date.now() || Date.now() - lastStatus > 30_000) {
      lastStatus = Date.now();
      renderStatus();
    }
  }, 1000);
})();
