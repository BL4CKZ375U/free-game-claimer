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
import { LANG, joinNames, relative, storedText, storeName, storeShort, t, tn, translatePage } from '../shared/i18n.js';
import { rateCardDue } from './rate.js';

const api = globalThis.browser ?? globalThis.chrome;
const local = /** @type {FgcStorageArea} */ (api.storage.local);
const GUIDE_URL = `${SITE_URL}guide/`;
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
/** Keeps a text's own order inside a right-to-left line: without it, Arabic puts the store's name inside the date. */
const isolate = (text) => `\u2068${text}\u2069`;
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');

function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return t('justNow');
  if (m < 60) return relative(-m, 'minute');
  const h = Math.round(m / 60);
  return h < 48 ? relative(-h, 'hour') : relative(-Math.round(h / 24), 'day');
}

function until(ts) {
  const m = Math.round((ts - Date.now()) / 60000);
  if (m < 60) return relative(Math.max(1, m), 'minute');
  return new Date(ts).toLocaleString(undefined, { ...(m < 24 * 60 ? {} : { weekday: 'short' }), hour: '2-digit', minute: '2-digit' });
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
  return el('div', { class: cls },
    el('span', { text: tn('accessNeeded', missing.length, joinNames(missing.map(storeShort))) }),
    el('button', {
      text: missing.length > 1 ? t('allowAll') : t('allow'),
      title: t('allowTitle'),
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
    el('h3', { id: 'askTitle', text: t('autoTitle') }),
    el('p', {
      text: `${tn('gamesWaiting', n)} ${t('autoText')}`,
    }),
    el('div', { class: 'ask-actions' },
      el('button', { class: 'run', text: t('autoOn'), onclick: () => answer('on', t('autoOnNote')) }),
      el('button', { class: 'ghost', text: t('notNow'), title: t('autoLaterTitle'), onclick: () => answer('later', t('autoLaterNote')) }),
      el('button', { class: 'link', text: t('dontAsk'), onclick: () => answer('never', t('autoNeverNote')) })
    )
  );
}

/* ------------------------------------------------------------ rate us */

const REVIEW_URL = IS_FIREFOX ? REVIEW_URLS.firefox : / Edg\//.test(navigator.userAgent) ? REVIEW_URLS.edge : REVIEW_URLS.chrome;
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
    el('h3', { id: 'rateTitle', text: t('rateTitle') }),
    el('p', { text: t('rateText') }),
    el('div', { class: 'ask-actions' },
      el('button', { class: 'run', text: t('rateYes'), onclick: () => answer('rate', t('rateYesNote')) }),
      el('button', {
        class: 'ghost',
        text: t('notNow'),
        title: lastAsk ? t('rateLastTitle') : t('rateLaterTitle'),
        onclick: () => answer('later', lastAsk ? t('rateNeverNote') : t('rateLaterNote')),
      }),
      el('button', { class: 'link', text: t('dontAsk'), onclick: () => answer('never', t('rateNeverNote')) })
    )
  );
}

/* ------------------------------------------------------------- status */

function itemState(item) {
  const c = state.claimed[item.key];
  if (c) return c.how === 'owned' ? [t('stInLibrary'), 'ok'] : [t('stClaimed'), 'ok'];
  if (item.status === 'owned') return [t('stInLibrary'), 'ok'];
  if (item.status === 'upcoming') return [t('freeFrom', fmtDate(item.startDate)), 'soon'];
  if (item.status === 'filtered') return [t('stSkipped'), 'off'];
  if (item.status === 'manual') return [t('stClaimOnStore'), 'soon'];
  if (state.ignored[item.key]) return [t('stIgnored'), 'off'];
  const a = state.attempts[item.key];
  if (a?.status === 'unavailable') return [t('stNotAvailable'), 'off'];
  if (item.regionLocked) return [t('stNotAvailable'), 'off'];
  if (a?.status === 'notFree') return [t('stNotFree'), 'off'];
  if (a?.status === 'external') return [t('stClaimOnStore'), 'soon'];
  if (a?.status === 'linkRequired') return [t('stLinkAccount'), 'wait'];
  if (item.store === 'prime' && !state.settings.primeDestinations[item.destination || 'aga']) return [t('stNotSelected'), 'off'];
  if (a && a.count >= MAX_ATTEMPTS && Date.now() - a.at < RETRY_AFTER_MS) return [t('stFailed'), 'bad'];
  if (state.running?.message?.includes(item.title)) return [t('stClaiming'), 'wait'];
  if (state.storeStatus[item.store]?.status === 'notLoggedIn') return [t('stLoginNeeded'), 'wait'];
  if (!state.settings.autoClaim) return [t('stNotClaimed'), 'wait'];
  return [a ? t('stRetrying', a.count, MAX_ATTEMPTS) : t('stWaiting'), 'wait'];
}

function metaLine(item) {
  const parts = [storeName(item.store)];
  if (item.status === 'upcoming') parts.push(t('freeRange', fmtDate(item.startDate), fmtDate(item.endDate)));
  else if (item.endDate) parts.push(t('freeUntil', fmtDate(item.endDate)));
  else if (item.status !== 'manual') parts.push(t('freeToKeep'));
  if (item.destination && PRIME_DESTINATIONS[item.destination]) parts.push(PRIME_DESTINATIONS[item.destination]);
  if (item.reviews?.total) parts.push(t('percentPositive', item.reviews.positive));
  return parts.join(' · ');
}

/* ----------------------------------------------------------- render */

function render() {
  const claimedCount = Object.values(state.claimed).filter((c) => c.how === 'claimed').length;
  $('claimedCount').textContent = tn('gamesClaimed', claimedCount);
  $('runBtn').disabled = !!state.running;
  $('runBtn').textContent = state.running ? t('running') : t('checkNow');
  $('runBtn').title = state.settings.autoClaim ? t('checkNowTitleClaim') : t('checkNowTitleList');
  renderBanners();
  renderChips();
  renderCodes();
  renderGames();
  renderHistory();
  renderStatus();
}

const guideLink = () => el('a', { href: GUIDE_URL, text: t('howTo'), onclick: (e) => { e.preventDefault(); openTab(GUIDE_URL); } });

function renderBanners() {
  const box = $('banners');
  box.replaceChildren();
  if (!state.settings.welcomeDone) {
    box.append(
      el('div', { class: 'banner info' },
        el('span', {},
          el('strong', { text: `${t('welcome')} ` }),
          `${t('welcomeText')} `,
          guideLink()
        ),
        el('button', {
          text: t('gotIt'),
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
        el('span', { text: t('updatedTo', state.whatsNew.version) }),
        el('button', { text: t('whatsNew'), onclick: () => { openTab(`${SITE_URL}changelog/`); send({ type: 'fgc:dismissWhatsNew' }); } }),
        el('button', { class: 'ghosty', text: t('dismiss'), 'aria-label': t('dismissWhatsNew'), onclick: () => send({ type: 'fgc:dismissWhatsNew' }) })
      )
    );
  }
  for (const s of STORE_ORDER) {
    if (!state.settings.stores[s] || !access[s]) continue;
    const st = state.storeStatus[s]?.status;
    if (st === 'notLoggedIn') {
      box.append(
        el('div', { class: 'banner' },
          el('span', { text: t('notLoggedInTo', storeName(s)) }),
          el('button', { text: t('logIn'), onclick: () => openTab(STORES[s].loginUrl) }),
          el('button', {
            text: t('loggedInContinue'),
            title: t('loggedInTitle', storeName(s)),
            onclick: async (e) => {
              const b = e.currentTarget;
              b.disabled = true;
              const r = await send({ type: 'fgc:loggedIn', store: s });
              b.textContent = r?.queued ? t('queued') : r?.ok ? t('checking') : t('couldNotStart');
            },
          })
        )
      );
    } else if (st === 'noPrime') {
      box.append(el('div', { class: 'banner' }, el('span', { text: t('noPrimeText') })));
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
    ['all', t('all'), toDo(visibleGames()).length],
    ...enabledStores().map((s) => /** @type {[string, string, number]} */ ([s, storeShort(s), toDo(state.games[s] || []).length])),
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
      el('h3', { text: t('codesTitle', open.length) }),
      ...open.map((c) =>
        el('div', { class: 'code-row' },
          el('div', { class: 'code-info' },
            el('div', { class: 'title', text: c.title }),
            el('div', { class: 'meta', text: t('redeemOn', c.destinationName || t('theStore')) }),
            el('code', { text: c.code })
          ),
          el('div', { class: 'code-actions' },
            el('button', {
              class: 'mini',
              text: t('copy'),
              onclick: async (e) => {
                await navigator.clipboard.writeText(c.code);
                e.target.textContent = t('copied');
              },
            }),
            c.destination === 'gog' && access.gog
              ? el('button', { class: 'mini', text: t('redeem'), onclick: () => send({ type: 'fgc:redeemCode', code: c.code }) })
              : el('button', { class: 'mini', text: t('open'), onclick: () => openTab(c.url) }),
            el('button', {
              class: 'mini',
              text: t('done'),
              title: t('markRedeemed'),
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
  if (!src) return el('div', { class: 'thumb empty', text: t('noImage') });
  const img = el('img', { class: 'thumb', src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(el('div', { class: 'thumb empty', text: t('noImage') })));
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
        isNew ? el('span', { class: 'new', text: t('new') }) : null
      ),
      el('div', { class: 'meta', text: metaLine(g) }),
      g.description ? el('div', { class: 'desc', text: g.description }) : null,
      el('div', { class: 'row-actions' },
        el('span', { class: `badge ${kind}`, text: label }),
        canClaim
          ? el('button', {
              class: 'mini',
              text: kind === 'bad' ? t('retry') : kind === 'off' && (a || g.regionLocked) ? t('tryAnyway') : t('claimNow'),
              onclick: (e) => {
                e.stopPropagation();
                send({ type: 'fgc:claim', key: g.key });
              },
            })
          : null,
        g.status === 'available' && !state.claimed[g.key]
          ? el('button', {
              class: 'mini ghosty',
              text: isIgnored ? t('unignore') : t('ignore'),
              title: isIgnored ? t('unignoreTitle') : t('ignoreTitle'),
              onclick: (e) => {
                e.stopPropagation();
                setIgnored(g.key, !isIgnored);
              },
            })
          : null,
        note ? el('span', { class: 'note', text: storedText(note) }) : null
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
        el('strong', { text: never ? t('noChecksYet') : t('noGiveaways') }),
        never ? t('noChecksYetText') : t('noGiveawaysText')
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
    ? el('div', { class: 'caught-up', text: tn('caughtUp', groups.done.length) })
    : null;
  box.replaceChildren(
    ...[
      caughtUp,
      section(t('secNow'), groups.now),
      section(t('secUpcoming'), groups.upcoming),
      section(t('secOther'), groups.other),
      section(t('secDone'), groups.done, { collapsed: true }),
      section(t('secIgnored'), groups.ignored, { collapsed: true }),
    ].filter(Boolean)
  );
}

function claimedList() {
  const q = historyQuery.trim().toLowerCase();
  return Object.values(state.claimed)
    .filter((c) => !q || c.title.toLowerCase().includes(q) || storeName(c.store).toLowerCase().includes(q))
    .sort((a, b) => b.at - a.at);
}

function renderHistory() {
  const items = claimedList();
  const all = Object.values(state.claimed);
  const byStore = STORE_ORDER.map((s) => [s, all.filter((c) => c.store === s && c.how === 'claimed').length]).filter(([, n]) => n);
  $('historySummary').textContent = byStore.length
    ? byStore.map(([s, n]) => `${storeShort(s)} ${n}`).join(' · ')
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
                el('div', { class: 'meta', text: `${isolate(storeName(c.store))} · ${isolate(new Date(c.at).toLocaleDateString())}` }),
                el('div', { class: 'row-actions' },
                  el('span', { class: 'badge ok', text: c.how === 'owned' ? t('alreadyOwned') : t('stClaimed') }),
                  c.verified === true ? el('span', { class: 'note', text: `✓ ${t('checkedInLibrary')}` }) : null,
                  c.note ? el('span', { class: 'note', text: storedText(c.note) }) : null
                )
              )
            )
          ),
        ])
      : [el('li', { class: 'empty-state' }, el('strong', { text: historyQuery ? t('noMatches') : t('nothingClaimed') }), historyQuery ? '' : t('nothingClaimedText'))])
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
    msg = left !== null && left > 0 && state.running.waitStore
      ? t('waitBeforeClaim', left, storeShort(state.running.waitStore))
      : state.running.message || t('working');
  } else {
    const parts = [state.lastRun ? t('lastCheck', ago(state.lastRun.at)) : t('notCheckedYet')];
    const alarms = await api.alarms.getAll();
    const next = alarms.filter((a) => a.name.startsWith('fgc-')).sort((a, b) => a.scheduledTime - b.scheduledTime)[0];
    if (next) parts.push(t('nextCheck', until(next.scheduledTime)));
    else if (state.settings.interval === 'startup') parts.push(t('nextAtStart'));
    else if (state.settings.interval === 'manual') parts.push(t('checksOff'));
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
        flag('epicSales', t('optSales'), t('optSalesHint')),
        flag('epicMobileAndroid', t('optAndroid'), t('optAndroidHint')),
        flag('epicMobileIos', t('optIos'), t('optIosHint')),
        flag('epicPace', t('optPace'), t('optPaceHint'))
      );
    case 'steam': {
      const range = el('input', { type: 'range', min: '0', max: '95', step: '5', value: s.steamMinPositive });
      const lab = el('small', { text: s.steamMinPositive ? t('atLeastPositive', s.steamMinPositive) : t('off') });
      range.addEventListener('input', () => (lab.textContent = Number(range.value) ? t('atLeastPositive', range.value) : t('off')));
      range.addEventListener('change', () => { s.steamMinPositive = Number(range.value); save(); });
      const num = el('input', { type: 'number', min: '0', step: '10', class: 'num', value: s.steamMinReviews });
      num.addEventListener('change', () => { s.steamMinReviews = Math.max(0, Number(num.value) || 0); save(); });
      return subGroup(
        el('label', { class: 'row' }, el('span', {}, t('optMinPositive'), lab), range),
        el('label', { class: 'row' }, el('span', {}, t('optMinReviews')), num),
        flag('steamSkipMature', t('optSkipMature')),
        flag('steamSkipAi', t('optSkipAi'), t('optSkipAiHint')),
        flag('steamIncludeDlc', t('optDlc'))
      );
    }
    case 'gog':
      return subGroup(flag('gogUnsubscribe', t('optGogMail'), t('optGogMailHint')));
    case 'fab':
      return subGroup(
        flag(
          'fabAcceptEula',
          t('optFabEula'),
          t('optFabEulaHint')
        )
      );
    case 'prime':
      return subGroup(
        el('p', { class: 'sub', text: t('primeGoTo') }),
        ...Object.entries(PRIME_DESTINATIONS).map(([k, name]) =>
          toggle(name, k === 'aga' ? t('primeInPlace') : k === 'epic' ? t('primeEpicLink') : t('primeCode'), s.primeDestinations[k], (v) => {
            s.primeDestinations[k] = v;
            save();
          })
        ),
        flag('primeRedeemGog', t('optRedeemGog'), t('optRedeemGogHint'))
      );
    case 'indiegala':
      return subGroup(flag('indiegalaWheel', t('optWheel'), t('optWheelHint')));
    case 'stove':
      return subGroup(
        flag('stoveAcceptTerms', t('optStoveTerms'), t('optStoveTermsHint')),
        flag('stoveSkipAdult', t('optSkipAdult'))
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
      el('h2', { id: 'riskTitle', text: t('riskTitle', storeName(key)) }),
      el('p', { id: 'riskText', text: t(STORES[key].risk) }),
      el('div', { class: 'risk-buttons' },
        el('button', { class: 'ghost', autofocus: true, text: t('cancel'), onclick: () => dialog.close() }),
        el('button', { class: 'risk-allow', text: t('allowAnyway'), onclick: () => dialog.close('allow') })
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
    if (!access[key]) return el('span', { class: 'store-state bad', text: t('stateNoAccess') });
    if (st?.status === 'notLoggedIn') return el('span', { class: 'store-state bad', text: t('stateLoggedOut') });
    if (st?.status === 'noPrime') return el('span', { class: 'store-state bad', text: t('stateNoPrime') });
    if (st?.status === 'error') return el('span', { class: 'store-state bad', text: t('stateErrors') });
    if (st?.status === 'ok') return el('span', { class: 'store-state ok', text: t('stateOk') });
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
        storeName(key),
        el('small', {},
          st,
          st ? ' · ' : null,
          el('a', { href: STORES[key].loginUrl, text: t('openSite'), onclick: (e) => { e.preventDefault(); openTab(STORES[key].loginUrl); } }),
          STORES[key].note ? ` · ${t(STORES[key].note)}` : null
        )
      ),
      input
    );
    return el('div', { class: 'store-block' }, row, s.stores[key] ? storeOptions(key) : null);
  });

  const interval = el('select', { id: 'interval' },
    ...Object.keys(INTERVALS).map((k) => el('option', { value: k, text: t(`every_${k}`), selected: k === s.interval }))
  );
  interval.addEventListener('change', () => { s.interval = interval.value; save(true).then(renderSettings); });
  const hour = el('select', {},
    ...Array.from({ length: 24 }, (_, h) =>
      el('option', { value: String(h), selected: h === Number(s.dailyHour), text: new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) })
    )
  );
  hour.addEventListener('change', () => { s.dailyHour = Number(hour.value); save(true); });
  const day = el('select', {},
    // 2 January 2000 was a Sunday.
    ...Array.from({ length: 7 }, (_, d) =>
      el('option', { value: String(d), selected: d === Number(s.weeklyDay), text: new Date(2000, 0, 2 + d).toLocaleDateString(LANG.replace('_', '-'), { weekday: 'long' }) })
    )
  );
  day.addEventListener('change', () => { s.weeklyDay = Number(day.value); save(true); });
  const tabMode = el('select', {},
    el('option', { value: 'tab', text: t('inTab'), selected: s.tabMode === 'tab' }),
    el('option', { value: 'window', text: t('inWindow'), selected: s.tabMode === 'window' })
  );
  tabMode.addEventListener('change', () => { s.tabMode = tabMode.value; save(); });

  $('settingsRoot').replaceChildren(
    el('h2', { text: t('schedule') }),
    el('div', { class: 'group-box' },
      el('label', { class: 'row' }, el('span', {}, t('checkEvery')), interval),
      s.interval === 'weekly' ? el('label', { class: 'row' }, el('span', {}, t('onDay'), el('small', { text: t('onDayHint') })), day) : null,
      s.interval === 'daily' || s.interval === 'weekly' ? el('label', { class: 'row' }, el('span', {}, t('atHour')), hour) : null,
      s.interval !== 'manual' && s.interval !== 'startup'
        ? toggle(t('checkOnStart'), null, s.runOnStartup, (v) => { s.runOnStartup = v; save(); })
        : null,
      toggle(t('claimAuto'), t('claimAutoHint'), s.autoClaim, (v) => { s.autoClaim = v; save(); }),
      el('label', { class: 'row' }, el('span', {}, t('openPagesIn')), tabMode)
    ),

    el('h2', { text: t('notifications') }),
    el('div', { class: 'group-box' },
      toggle(t('notifyClaimed'), t('notifyClaimedHint'), s.notifyClaimed, (v) => { s.notifyClaimed = v; save(); }),
      toggle(t('notifyNew'), t('notifyNewHint'), s.notifyNew, (v) => { s.notifyNew = v; save(); }),
      el('div', { class: 'row' },
        el('span', {}, t('notifyAlways'), el('small', { id: 'testNotifyNote', role: 'status' })),
        el('button', {
          class: 'ghost',
          text: t('sendTest'),
          onclick: async () => {
            const r = await send({ type: 'fgc:testNotify' });
            $('testNotifyNote').textContent = r?.ok
              ? t('testSent')
              : t('testRefused', r?.error || t('testBlocked'));
          },
        })
      )
    ),

    el('h2', { text: t('stores') }),
    el('div', { class: 'group-box' }, ...storeRows),

    el('h2', { text: t('data') }),
    el('div', { class: 'group-box' },
      el('div', { class: 'row' },
        el('span', {}, t('forget'), el('small', { text: t('forgetHint') })),
        el('button', {
          class: 'ghost danger',
          text: t('reset'),
          onclick: async () => {
            if (confirm(t('forgetConfirm'))) await send({ type: 'fgc:resetHistory' });
          },
        })
      )
    ),
    el('p', { class: 'fine' },
      t('version', api.runtime.getManifest().version_name || api.runtime.getManifest().version), ' · ',
      guideLink()
    ),
    el('p', { class: 'fine', text: t('privacyText') })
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
  const a = el('a', { href: url, download: `loot-magpie-${new Date().toISOString().slice(0, 10)}.csv` });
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
    `Loot Magpie ${m.version_name || m.version}`,
    `Browser: ${navigator.userAgent}`,
    `Language: ${LANG}`,
    `Settings: ${JSON.stringify(settings)}`,
    `Site access: ${JSON.stringify(access)}`,
    `Store status: ${scrub(JSON.stringify(state.storeStatus))}`,
    'Recent log:',
    ...state.log.slice(-60).map((l) => `${new Date(l.at).toISOString()} ${l.level === 'error' ? 'ERR ' : ''}${scrub(l.msg)}`),
  ];
  await navigator.clipboard.writeText(lines.join('\n'));
  $('copyDiagNote').textContent = t('diagCopied');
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
    ? t('reportCopied')
    : t('reportRefused');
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
  translatePage(document);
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
