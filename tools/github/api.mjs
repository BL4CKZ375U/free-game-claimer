// Small helpers shared by the GitHub workflows' scripts in this folder.
// The event is read from the payload file GitHub writes, never from the command line or
// the workflow file: issue and comment text is untrusted, so it must never become code.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const API = 'https://api.github.com';

async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'content-type': 'application/json',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw Object.assign(new Error(`GitHub answered HTTP ${res.status} to ${method} ${new URL(url).pathname}`), { status: res.status });
  return res.json();
}

/** The two APIs the scripts need. `path` is relative to this repo, e.g. "/issues". */
export const github = {
  rest: (method, path, body) => call(method, `${API}/repos/${process.env.GITHUB_REPOSITORY}${path}`, body),
  async graphql(query, variables) {
    const r = await call('POST', `${API}/graphql`, { query, variables });
    if (r.errors?.length) throw new Error(`GitHub GraphQL: ${r.errors.map((e) => e.type || 'error').join(', ')}`);
    return r.data;
  },
};

/** Runs `main(event, github)` when `moduleUrl` is the script node was started with (not when a test imports it). */
export async function runScript(moduleUrl, main) {
  if (!process.argv[1] || pathToFileURL(process.argv[1]).href !== moduleUrl) return;
  await main(JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')), github);
}
