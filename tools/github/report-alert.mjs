// Problem-report alert (.github/workflows/report-alert.yml): when several people report the
// same store with the same extension version within two days, the store has probably changed
// its site, so one alert issue is opened that links to the reports.
//
// Each run looks at every recent report, not only the one that started it, so a run that
// GitHub skipped (or that failed) is made up for by the next one.
// The alert holds only the store, the version and issue numbers, never text from a report.
import { runScript } from './api.mjs';

export const WINDOW_MS = 48 * 60 * 60_000;
export const MIN_USERS = 3;
export const ALERT_LABEL = 'alert';
const ALERT_AUTHOR = 'github-actions[bot]';
const MAX_LINKS = 50;
const MAX_PAGES = 10;

// The options of the Store question in .github/ISSUE_TEMPLATE/problem-report.yml.
export const STORES = ['Epic Games', 'Steam', 'GOG', 'IndieGala', 'itch.io', 'STOVE', 'Prime Gaming', 'Fab', 'Other stores', 'The extension itself'];

/** The store and version in a problem report's text, or null when either is missing or odd. */
export function parseReport(body) {
  const lines = String(body ?? '').split(/\r?\n/).map((l) => l.slice(0, 200).trim());
  const heading = lines.indexOf('### Store');
  if (heading < 0) return null;
  const answer = lines.slice(heading + 1).find(Boolean);
  const store = STORES.find((s) => s === answer);
  // The diagnostics come after the free text, so the last heading is the form's own.
  const diagnostics = lines.lastIndexOf('### Diagnostics');
  if (!store || diagnostics < 0) return null;
  // Their first line, as written by copyDiagnostics() in src/popup/popup.js. Up to 2.1.0 the name was Free Game Claimer.
  for (const line of lines.slice(diagnostics + 1)) {
    const version = line.match(/^(?:Loot Magpie|Free Game Claimer) v?(\d{1,4}\.\d{1,4}\.\d{1,4}(?:-rc\.\d{1,4})?)$/)?.[1];
    if (version) return { store, version };
  }
  return null;
}

/** The store, version and links of an alert this workflow opened, or null for any other issue. */
export function parseAlert(issue) {
  if (issue.user?.login !== ALERT_AUTHOR) return null;
  const m = String(issue.body ?? '').match(/^<!-- fgc-alert: ([A-Za-z ]{1,40}) \| ([\w.-]{1,40}) -->/);
  if (!m) return null;
  const numbers = [...issue.body.matchAll(/^- #(\d{1,10})$/gm)].map((x) => Number(x[1]));
  return { key: `${m[1]} | ${m[2]}`, numbers };
}

/**
 * What to do about the reports in `issues`, given the existing alerts (open and closed).
 * @returns {{ action: 'create' | 'update', number?: number, store: string, version: string, reports: number[] }[]}
 */
export function decideAlerts(issues, alerts, now) {
  const groups = new Map();
  for (const issue of issues) {
    if (issue.pull_request || !issue.user || issue.user.type === 'Bot') continue;
    if (issue.labels?.some((l) => (l.name ?? l) === ALERT_LABEL)) continue;
    const at = Date.parse(issue.created_at);
    if (!(now - at <= WINDOW_MS)) continue;
    const report = parseReport(issue.body);
    if (!report) continue;
    const key = `${report.store} | ${report.version}`;
    if (!groups.has(key)) groups.set(key, { ...report, issues: [] });
    groups.get(key).issues.push({ number: issue.number, user: issue.user.id, at });
  }

  const actions = [];
  for (const [key, { store, version, issues: found }] of groups) {
    const same = alerts.map((a) => ({ ...a, ...parseAlert(a) })).filter((a) => a.key === key);
    const open = same.find((a) => a.state === 'open');
    if (open) {
      const reports = [...new Set([...open.numbers, ...found.map((i) => i.number)])].sort((a, b) => a - b).slice(-MAX_LINKS);
      if (reports.some((n) => !open.numbers.includes(n))) actions.push({ action: 'update', number: open.number, store, version, reports });
      continue;
    }
    // The owner closed an alert: only reports made after that can open a new one.
    const closedAt = Math.max(0, ...same.map((a) => Date.parse(a.closed_at) || 0));
    const fresh = found.filter((i) => i.at > closedAt);
    if (new Set(fresh.map((i) => i.user)).size < MIN_USERS) continue;
    actions.push({ action: 'create', store, version, reports: fresh.map((i) => i.number).sort((a, b) => a - b).slice(-MAX_LINKS) });
  }
  return actions;
}

export const alertTitle = ({ store, version }) => `Alert: several problem reports for ${store} (${version})`;

export const alertBody = ({ store, version, reports }) =>
  [
    `<!-- fgc-alert: ${store} | ${version} -->`,
    `At least ${MIN_USERS} people reported a problem with **${store}** in version **${version}** within 48 hours. The store may have changed its site.`,
    '',
    'Reports:',
    ...reports.map((n) => `- #${n}`),
    '',
    'New reports for the same store and version are added here while this issue is open. Close it when the problem is fixed.',
  ].join('\n');

async function list(rest, query) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const part = await rest('GET', `/issues?state=all&per_page=100&page=${page}&${query}`);
    all.push(...part);
    if (part.length < 100) break;
  }
  return all;
}

export async function main(event, { rest }, now = Date.now()) {
  const recent = await list(rest, `since=${new Date(now - WINDOW_MS).toISOString()}`);
  const alerts = await list(rest, `labels=${ALERT_LABEL}`);
  const actions = decideAlerts(recent, alerts, now);
  if (!actions.length) console.log(`No alert needed (${recent.length} recently updated issues checked).`);
  for (const a of actions) {
    if (a.action === 'update') {
      await rest('PATCH', `/issues/${a.number}`, { body: alertBody(a) });
      console.log(`Updated alert #${a.number}: ${a.store} ${a.version}, ${a.reports.length} reports.`);
      continue;
    }
    // The label has to exist first; HTTP 422 means it already does.
    await rest('POST', '/labels', { name: ALERT_LABEL, color: 'b60205', description: 'Several people reported the same problem' }).catch((e) => {
      if (e.status !== 422) throw e;
    });
    const made = await rest('POST', '/issues', { title: alertTitle(a), body: alertBody(a), labels: [ALERT_LABEL] });
    console.log(`Opened alert #${made.number}: ${a.store} ${a.version}, ${a.reports.length} reports.`);
  }
}

await runScript(import.meta.url, main);
