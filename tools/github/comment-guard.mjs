// Scam-comment guard (.github/workflows/comment-guard.yml): scammers answer issues with
// "download this fix" and a link to malware. This hides such a comment as spam. It never
// deletes, blocks or locks anything, and the owner can unhide a comment in one click.
//
// Hiding a real user's comment is worse than missing a scam, so all of this must be true:
// - the writer has no role in the repo, and isn't the person who opened the issue;
// - there is a link to a file host, a link shortener, or a program or archive, and it isn't
//   on this repo, its website, a browser store or a game store;
// - right next to that link, the comment tells the reader to download or run a fix (or to
//   download a file that comes with a password, the other common form of this scam);
// - nothing suggests a warning about a scam, or someone sharing their own log or recording.
// The text is compared word by word instead of with long patterns, so no comment can make it slow.
import { runScript } from './api.mjs';

const words = (s) => new Set(s.trim().split(/\s+/));

// Only people with no history here are ever acted on; owners, members, collaborators and contributors are not.
const STRANGERS = words('NONE FIRST_TIMER FIRST_TIME_CONTRIBUTOR');

// Never counted, including their subdomains.
const SAFE_HOSTS = [
  'bl4ckz375u.github.io',
  'chromewebstore.google.com', 'chrome.google.com', 'addons.mozilla.org', 'microsoftedge.microsoft.com', 'addons.opera.com',
  'epicgames.com', 'steampowered.com', 'steamcommunity.com', 'gog.com', 'indiegala.com', 'gaming.amazon.com', 'luna.amazon.com', 'fab.com',
  'gamerpower.com', 'itch.io', 'humblebundle.com', 'onstove.com', 'legacygames.com', 'microsoft.com', 'meta.com',
];
const REPO_HOSTS = ['github.com', 'raw.githubusercontent.com', 'codeload.github.com'];
// The old name still redirects here.
const REPO_PATHS = ['/bl4ckz375u/loot-magpie', '/bl4ckz375u/free-game-claimer'];
const FILE_HOSTS = [
  'mediafire.com', 'mega.nz', 'mega.io', 'gofile.io', 'dropbox.com', 'drive.google.com', 'drive.usercontent.google.com', 'onedrive.live.com', '1drv.ms',
  'wetransfer.com', 'we.tl', 'pixeldrain.com', 'workupload.com', 'file.io', 'sendspace.com', 'krakenfiles.com', 'catbox.moe', 'transfer.sh',
  'limewire.com', '4shared.com', 'uploadhaven.com', 'anonfiles.com', 'zippyshare.com',
];
const SHORTENERS = [
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly', 'is.gd', 'v.gd', 'rb.gy', 'shorturl.at', 't.ly', 'ow.ly', 'buff.ly', 'rebrand.ly', 'tiny.cc', 's.id',
];
const FILE_TYPES = words('zip rar 7z tar gz tgz iso exe msi msix bat cmd scr ps1 vbs jar apk dmg pkg crx xpi');

const STRONG_VERBS = words('download install run launch execute extract unzip');
const WEAK_VERBS = words('try use grab get open');
const FIX_NOUNS = words('fix hotfix bugfix patch solution');
const FIX_ADJECTIVES = words('fixed patched updated working');
const FIX_THINGS = words('version build file extension release installer copy');
const FIX_VERBS = words('fixes solves resolves');
const POINTERS = words('the this a here official quick working latest');
// Before a verb: the writer is talking about themselves, or saying not to.
const NOT_ADVICE = words("i i'm i've i'd we my me not never don't dont didn't doesn't can't cannot won't couldn't isn't tried trying unable failed");
const PASSWORDS = words('password pass pwd passwd');
// Anywhere in the comment: a warning about a scam, or someone sharing evidence.
const VETO = words(`scam scams scammer scammers malware virus trojan stealer phishing beware suspicious spam
  log logs screenshot screenshots screencast recording recordings video diagnostics har`);

const onHost = (host, list) => list.some((h) => host === h || host.endsWith(`.${h}`));

/** Why a link is risky ('file host', 'short link' or 'file download'), with its host, or null. */
export function riskyLink(text) {
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.toLowerCase();
  if (onHost(host, SAFE_HOSTS)) return null;
  if (REPO_HOSTS.includes(host) && REPO_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return null;
  if (onHost(host, FILE_HOSTS)) return { kind: 'file host', host };
  if (onHost(host, SHORTENERS)) return { kind: 'short link', host };
  // A name like "fix.zip" on its own is text, not a link: the file must be in the path.
  if (FILE_TYPES.has(path.match(/\.([a-z0-9]{2,4})$/)?.[1])) return { kind: 'file download', host };
  return null;
}

/** The comment's sentences as word lists, each with its risky links. Quotes and code blocks are left out. */
function sentences(body) {
  const out = [];
  let current;
  const next = () => out.push((current = { words: [], links: [], question: false }));
  let fence = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && !/^\s{0,3}>/.test(line)) {
      next();
      for (const token of line.split(/[\s<>()[\]"|]+/)) {
        const isLink = /^[*_`]*(https?:\/\/|[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63}){1,5}\/)/i.test(token);
        const text = token.slice(0, 2000).replace(/^[*_`]+/, '').replace(/[*_`.,;:!?']{1,20}$/, '');
        if (isLink) {
          const risky = riskyLink(text);
          if (risky) current.links.push(risky);
        } else {
          current.words.push(...(token.toLowerCase().replace(/’/g, "'").match(/[a-z0-9']+/g) || []));
        }
        // A comma separates "I had this too" from "download this fix".
        if (/[,;]$/.test(token)) current.words.push(',');
        if (/[.!?][*_`]*$/.test(token)) {
          current.question = /\?[*_`]*$/.test(token);
          next();
        }
      }
    }
  }
  return out.filter((s) => s.words.length || s.links.length);
}

/** True when the verb at `i` is advice to the reader, not "I tried to download" or "don't run". */
function isAdvice(list, i) {
  const start = list.lastIndexOf(',', i) + 1;
  return !list.slice(Math.max(start, i - 8), i).some((w) => NOT_ADVICE.has(w));
}

const isFix = (list, i) => FIX_NOUNS.has(list[i]) || (FIX_ADJECTIVES.has(list[i]) && FIX_THINGS.has(list[i + 1]));

/** What a sentence tells the reader to do: 'fix' (download or run a fix), 'download' (download something) or null. */
function advice({ words: list, question }) {
  if (question) return null;
  let found = null;
  for (let i = 0; i < list.length; i++) {
    const strong = STRONG_VERBS.has(list[i]);
    if (!(strong || WEAK_VERBS.has(list[i])) || !isAdvice(list, i)) continue;
    if (strong) found = 'download';
    // "download this fix", "run the patched version", "download it, it fixes the problem"
    for (let j = i + 1; j <= i + 8 && j < list.length && !NOT_ADVICE.has(list[j]); j++) {
      if (strong ? isFix(list, j) || FIX_VERBS.has(list[j]) : isFix(list, j) && list[j - 1] !== 'to') return 'fix';
    }
    // "here is the fix, download it"
    for (let j = i - 1; strong && j > 0 && j >= i - 8 && !NOT_ADVICE.has(list[j]); j--) {
      if (isFix(list, j) && POINTERS.has(list[j - 1])) return 'fix';
    }
  }
  return found;
}

/** Whether to hide a comment with this text: null, or the reason, for the run's log. */
export function scamReason(body) {
  const all = sentences(String(body ?? ''));
  const vocabulary = new Set(all.flatMap((s) => s.words));
  if ([...vocabulary].some((w) => VETO.has(w))) return null;
  const password = [...vocabulary].some((w) => PASSWORDS.has(w));
  for (let i = 0; i < all.length; i++) {
    const told = advice(all[i]);
    if (!told || (told === 'download' && !password)) continue;
    // The link is in the same sentence, or stands (almost) alone right before or after it.
    const beside = [all[i - 1], all[i + 1]].filter((s) => s && s.words.length <= 3);
    const link = [all[i], ...beside].flatMap((s) => s.links)[0];
    if (link) return `${link.kind} link (${link.host}) with advice to download ${told === 'fix' ? 'or run a fix' : 'a file that has a password'}`;
  }
  return null;
}

/** Whether to act on an issue_comment event: { hide, why }. */
export function decide(event) {
  const { comment, issue, sender } = event;
  if (!['created', 'edited'].includes(event.action) || !comment?.node_id || !comment.user) return { hide: false, why: 'nothing to check' };
  if (comment.user.type !== 'User') return { hide: false, why: 'written by a bot' };
  if (!STRANGERS.has(comment.author_association)) return { hide: false, why: 'the writer has a role in this repo' };
  if (comment.user.id === issue?.user?.id) return { hide: false, why: 'written by the person who opened the issue' };
  if (sender?.id !== comment.user.id) return { hide: false, why: 'edited by a maintainer' };
  const reason = scamReason(comment.body);
  return reason ? { hide: true, why: reason } : { hide: false, why: 'does not look like a scam' };
}

export async function main(event, { graphql }) {
  const { hide, why } = decide(event);
  const id = Number(event.comment?.id);
  if (!hide) return console.log(`Comment ${id} left alone: ${why}.`);
  await graphql(
    'mutation($id: ID!) { minimizeComment(input: { subjectId: $id, classifier: SPAM }) { minimizedComment { isMinimized } } }',
    { id: event.comment.node_id },
  );
  console.log(`Comment ${id} hidden as spam: ${why}. To undo: open the comment's menu on GitHub and choose Unhide.`);
}

await runScript(import.meta.url, main);
