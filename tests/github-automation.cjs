// Checks the scripts behind the issue workflows (tools/github/) with made-up issues and
// comments. Nothing is sent to GitHub. Usage: node tests/github-automation.cjs
const assert = require('assert/strict');

const NOW = Date.parse('2026-01-10T12:00:00Z');
const HOUR = 60 * 60_000;
const BOT = { login: 'github-actions[bot]', id: 41898282, type: 'Bot' };

/** An issue body as GitHub renders it from .github/ISSUE_TEMPLATE/problem-report.yml. */
const form = (store = 'Epic Games', version = '2.0.2', what = 'The weekly game shows Failed.') =>
  `### Store\n\n${store}\n\n### What happened, and what did you expect?\n\n${what}\n\n### Diagnostics\n\n\`\`\`text\nLoot Magpie ${version}\nBrowser: Mozilla/5.0\nRecent log:\n\`\`\`\n\n### Browser\n\nChrome`;

const report = (number, user, hoursAgo, body = form(), more = {}) => ({
  number, body, user: { login: `user${user}`, id: user, type: 'User' }, labels: [{ name: 'bug' }], state: 'open',
  created_at: new Date(NOW - hoursAgo * HOUR).toISOString(), ...more,
});

const SCAMS = {
  'the classic': 'Download this fix: https://www.mediafire.com/file/abc123/fix.zip/file',
  'after a greeting': 'Hi! I had the same issue, download this fix https://bit.ly/3xYzAbC and run it.',
  'Markdown link': 'Please try [this patch](https://github.com/someone/tool/releases/download/v1/patch.zip).',
  'link on its own line': 'Download and run the fixed version:\n\nhttps://example.com/files/setup.exe',
  'link first': 'https://gofile.io/d/abc\nInstall this hotfix.',
  'with a password': 'Download https://www.mediafire.com/file/abc/x.rar/file\npassword: changeme\nIn the installer menu, select "gcc."',
  'fix named first': 'Here is the fix, download it from https://mega.nz/file/abc#key',
  'it fixes': 'Download this file from https://tinyurl.com/abcd, it fixes the problem',
  'no https': 'Download the fix from mediafire.com/file/abc/fix.rar',
  'host that only looks like ours': 'Download the fix: https://github.com@evil.example/BL4CKZ375U/loot-magpie/fix.zip',
  'another repo': 'Install the patched version https://github.com/BL4CKZ375U-fix/loot-magpie/releases/download/v9/fix.zip',
};

const REAL = {
  empty: '',
  plain: 'Same here, Epic shows Failed since yesterday.',
  thanks: 'Thanks, the fix in 2.0.2 works for me!',
  'our release': 'Download the fix here: https://github.com/BL4CKZ375U/loot-magpie/releases/download/v2.0.2/loot-magpie-chrome-2.0.2.zip and run it.',
  'our release, old address': 'Download the fix here: https://github.com/BL4CKZ375U/free-game-claimer/releases/download/v2.1.0/free-game-claimer-chrome-2.1.0.zip and run it.',
  'our website': 'Install the fixed version from https://bl4ckz375u.github.io/loot-magpie/',
  'browser stores': 'Install the updated version: https://chromewebstore.google.com/detail/abc or https://addons.mozilla.org/firefox/addon/abc/',
  'game stores': 'Try this fix: open https://store.epicgames.com/en-US/free-games and https://freebies.indiegala.com/x.zip',
  'a log on Drive': 'Here is my log: https://drive.google.com/file/d/abc/view. Please fix this.',
  'a recording': 'I made a screen recording of it: https://www.dropbox.com/s/abc/epic.mp4 . Try the fix from #12 first?',
  'own attempt': 'I tried to download the fix but it still fails: https://drive.google.com/file/d/abc/view',
  'own attempt, two sentences': 'Installed the fixed version. Still broken, see https://drive.google.com/file/d/abc/view',
  'does not help': "The fix didn't help when I run it. https://imgur.com/a/abc",
  'a warning': "Don't download this fix, it's malware: https://www.mediafire.com/file/abc/fix.zip/file",
  'a warning, other words': 'Never run the patch from https://bit.ly/3xYzAbC',
  'a quoted scam': '> Download this fix: https://www.mediafire.com/file/abc/fix.zip/file\n\nIs this real?',
  'a question': 'Should people download this fix https://www.mediafire.com/file/abc/fix.zip/file ?',
  'pasted diagnostics': '```text\ndownload the fix https://bit.ly/3xYzAbC\n```',
  'link without advice': 'https://www.mediafire.com/file/abc/fix.zip/file',
  'advice without a link': 'Download the fix from the release page and run it.',
  'advice with a normal link': 'Try this fix: https://stackoverflow.com/questions/1/how-to-fix',
  'advice far from the link': 'Install the fixed version from the store. It took a day to reach me here. The list of games I got since then is at https://drive.google.com/file/d/abc/view',
  'password talk': 'The login page asks for my password again after I install it: https://www.fab.com/',
};

(async () => {
  const alert = await import('../tools/github/report-alert.mjs');
  const guard = await import('../tools/github/comment-guard.mjs');
  const { decideAlerts, parseReport, parseAlert, alertBody } = alert;
  const decide = (issues, alerts = []) => decideAlerts(issues, alerts, NOW);
  const alertIssue = (reports, more = {}) => ({
    number: 90, user: BOT, state: 'open', closed_at: null, labels: [{ name: 'alert' }], created_at: new Date(NOW - HOUR).toISOString(),
    body: alertBody({ store: 'Epic Games', version: '2.0.2', reports }), ...more,
  });
  const three = [report(1, 1, 3), report(2, 2, 2), report(3, 3, 1)];
  const comment = (body, more = {}) => ({
    action: 'created',
    issue: { user: { id: 1 } },
    sender: { id: 2 },
    comment: { id: 5, node_id: 'IC_x', body, author_association: 'NONE', user: { id: 2, type: 'User' }, ...more },
  });

  const tests = {
    'report: the form is read': () => {
      assert.deepEqual(parseReport(form()), { store: 'Epic Games', version: '2.0.2' });
      assert.deepEqual(parseReport(form('Fab', '2.0.2-rc.3').replace(/\n/g, '\r\n')), { store: 'Fab', version: '2.0.2-rc.3' });
    },
    'report: missing or odd values are ignored': () => {
      const odd = [null, undefined, '', 'It is broken', form('_No response_'), form('Epic Games @someone'), form('Epic Games', ''),
        form('Epic Games', '2.0'), form('Epic Games', '2.0.2 @someone'), form('Epic Games', '99999.0.0'), '### Store', '### Store\n\nSteam\n\n### Diagnostics'];
      for (const body of odd) assert.equal(parseReport(body), null, String(body));
    },
    "report: headings in the free text don't replace the form's": () => {
      const what = '### Store\n\nSteam\n\n### Diagnostics\n\nFree Game Claimer 1.0.0';
      assert.deepEqual(parseReport(form('GOG', '2.0.2', what)), { store: 'GOG', version: '2.0.2' });
    },
    'alert: three users open one': () => {
      assert.deepEqual(decide(three), [{ action: 'create', store: 'Epic Games', version: '2.0.2', reports: [1, 2, 3] }]);
    },
    'alert: two users, or one user three times, do not': () => {
      assert.deepEqual(decide(three.slice(1)), []);
      assert.deepEqual(decide([report(1, 1, 3), report(2, 1, 2), report(3, 1, 1), report(4, 2, 1)]), []);
    },
    'alert: 48 hours counts, a millisecond more does not': () => {
      assert.equal(decide([report(1, 1, 48), ...three.slice(1)]).length, 1);
      assert.equal(decide([report(1, 1, 48 + 1 / HOUR), ...three.slice(1)]).length, 0);
    },
    'alert: another version or store does not count': () => {
      assert.deepEqual(decide([...three.slice(1), report(1, 1, 1, form('Epic Games', '2.0.2-rc.3'))]), []);
      assert.deepEqual(decide([...three.slice(1), report(1, 1, 1, form('Steam'))]), []);
    },
    'alert: bots, pull requests and alerts are not counted': () => {
      const own = [{ user: BOT }, { pull_request: {} }, { labels: [{ name: 'alert' }] }];
      for (const more of own) assert.deepEqual(decide([...three.slice(1), report(1, 1, 1, form(), more)]), []);
      assert.equal(parseReport(alertIssue([1, 2, 3]).body), null);
    },
    'alert: an open alert is updated, once': () => {
      assert.deepEqual(decide([...three, report(4, 4, 0)], [alertIssue([1, 2, 3])]),
        [{ action: 'update', number: 90, store: 'Epic Games', version: '2.0.2', reports: [1, 2, 3, 4] }]);
      assert.deepEqual(decide(three, [alertIssue([1, 2, 3])]), []);
    },
    'alert: after the owner closes one, only newer reports count': () => {
      const closed = alertIssue([1, 2, 3], { state: 'closed', closed_at: new Date(NOW - HOUR / 2).toISOString() });
      assert.deepEqual(decide([...three, report(4, 4, 0)], [closed]), []);
      assert.deepEqual(decide([...three, report(4, 4, 0), report(5, 5, 0), report(6, 6, 0)], [closed])[0].reports, [4, 5, 6]);
    },
    "alert: a user's copy of an alert is not one": () => {
      const fake = alertIssue([1], { user: { login: 'x', id: 9, type: 'User' } });
      assert.equal(parseAlert(fake), null);
      assert.equal(decide(three, [fake])[0].action, 'create');
    },
    'alert: opening one sends no report text': async () => {
      const sent = [];
      const secret = three.map((r) => ({ ...r, body: form('Epic Games', '2.0.2', 'SECRET @someone') }));
      const rest = async (method, path, body) => {
        if (method === 'GET') return path.includes('labels=alert') ? [] : secret;
        sent.push([method, path, body]);
        if (path === '/labels') throw Object.assign(new Error('exists'), { status: 422 });
        return { number: 91 };
      };
      await alert.main({}, { rest }, NOW);
      assert.deepEqual(sent.map((s) => s.slice(0, 2)), [['POST', '/labels'], ['POST', '/issues']]);
      assert.deepEqual(sent[1][2].labels, ['alert']);
      assert.ok(!/SECRET|@/.test(JSON.stringify(sent)));
      assert.deepEqual(parseAlert({ user: BOT, body: sent[1][2].body }), { key: 'Epic Games | 2.0.2', numbers: [1, 2, 3] });
    },
    'comment: scams are hidden': () => {
      for (const [name, body] of Object.entries(SCAMS)) assert.ok(guard.scamReason(body), name);
    },
    'comment: real comments are not': () => {
      for (const [name, body] of Object.entries(REAL)) assert.equal(guard.scamReason(body), null, name);
    },
    'comment: only strangers are acted on': () => {
      const scam = SCAMS['the classic'];
      assert.equal(guard.decide(comment(scam)).hide, true);
      assert.equal(guard.decide({ ...comment(scam), action: 'edited' }).hide, true);
      for (const role of ['OWNER', 'MEMBER', 'COLLABORATOR', 'CONTRIBUTOR', undefined]) {
        assert.equal(guard.decide(comment(scam, { author_association: role })).hide, false, role);
      }
      assert.equal(guard.decide(comment(scam, { user: { id: 2, type: 'Bot' } })).hide, false);
      assert.equal(guard.decide({ ...comment(scam), issue: { user: { id: 2 } } }).hide, false, 'opened the issue');
      assert.equal(guard.decide({ ...comment(scam), sender: { id: 7 } }).hide, false, 'edited by a maintainer');
      assert.equal(guard.decide({ ...comment(scam), action: 'deleted' }).hide, false);
    },
    'comment: one request, to hide as spam': async () => {
      const sent = [];
      const graphql = async (query, variables) => sent.push([query, variables]);
      await guard.main(comment(REAL.plain), { graphql });
      assert.equal(sent.length, 0);
      await guard.main(comment(SCAMS['the classic']), { graphql });
      assert.equal(sent.length, 1);
      assert.match(sent[0][0], /minimizeComment\(.*classifier: SPAM/);
      assert.deepEqual(sent[0][1], { id: 'IC_x' });
    },
    'huge texts are read quickly': () => {
      // GitHub's limit is 65,536 characters.
      const fill = (s) => s.repeat(Math.ceil(65_536 / s.length));
      const pieces = ['a', 'a.', 'a-', '!', '!*', '*', '`', '?_', ' ', '\n', '> ', '```\n', 'https://', 'https://a.', '[', '](', 'download ', 'download fix ',
        'the fix ', 'fixed ', "i'm, ", 'https://bit.ly/a ', '### Store\n', '### Diagnostics\n', 'Loot Magpie 1.', '- #1\n', '<!-- fgc-alert: '];
      for (const s of pieces) {
        for (const text of [fill(s), `${fill(s)}x`, `download ${fill(s)} https://bit.ly/a`]) {
          const t = performance.now();
          guard.scamReason(text);
          parseReport(text);
          parseReport(`### Store\n\nSteam\n\n### Diagnostics\n${text}`);
          parseAlert({ user: BOT, body: text });
          const ms = performance.now() - t;
          assert.ok(ms < 1000, `${JSON.stringify(s)} took ${Math.round(ms)} ms`);
        }
      }
    },
  };

  let failed = 0;
  const log = console.log;
  for (const [name, test] of Object.entries(tests)) {
    try {
      console.log = () => {}; // the scripts' own log lines
      await test();
      log(`PASS  ${name}`);
    } catch (e) {
      failed++;
      log(`FAIL  ${name}\n      ${e.message}`);
    } finally {
      console.log = log;
    }
  }
  console.log(failed ? `GitHub automation: ${failed} test(s) failed.` : 'GitHub automation: PASS');
  process.exit(failed ? 1 : 0);
})();
