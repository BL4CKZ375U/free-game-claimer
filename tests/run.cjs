// Runs every mocked end-to-end scenario, then the security checks.
// Usage: npm test [-- <scenario> ...]   (FGC_TEST_JOBS=n to change parallelism; 1 = one at a time)
// Needs a build first (npm run build) and Playwright's Chromium.
const { spawn, execFileSync } = require('child_process');
const path = require('path');

const node = process.execPath;
const e2e = path.join(__dirname, 'e2e.cjs');
const only = process.argv.slice(2);
const all = execFileSync(node, [e2e, '--list'], { encoding: 'utf8' }).trim().split('\n');
const scenarios = only.length ? all.filter((s) => only.includes(s)) : all;
const jobs = Math.max(1, Number(process.env.FGC_TEST_JOBS) || 3);
const TIMEOUT_MS = 5 * 60_000;

// One browser launch at a time: each scenario starts its browser only once the previous
// one has printed "fgc:launched" (or exited). Launching several at once loads the machine
// enough to make timing-dependent results less reproducible.
let launchLock = Promise.resolve();

function run(name, file, args) {
  let release;
  const previous = launchLock;
  launchLock = new Promise((r) => (release = r));
  return previous.then(() => new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(node, [file, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const launchTimer = setTimeout(release, 30_000);
    child.stdout.on('data', (d) => {
      out += d;
      if (out.includes('fgc:launched')) setTimeout(release, 1000);
    });
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);
    child.on('close', (code) => {
      clearTimeout(timer);
      clearTimeout(launchTimer);
      release();
      const secs = Math.round((Date.now() - started) / 1000);
      resolve({ name, ok: code === 0, secs, out });
    });
  }));
}

(async () => {
  const results = [];
  const queue = [...scenarios];
  const worker = async () => {
    while (queue.length) {
      const name = queue.shift();
      const r = await run(name, e2e, [name]);
      console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${name.padEnd(14)} ${String(r.secs).padStart(3)} s`);
      // Always shown, so a scenario that then passes alone still leaves its evidence.
      if (!r.ok) console.log(`\n===== first run of ${name} (failed) =====\n${r.out}\n===== end of ${name} =====\n`);
      results.push(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, scenarios.length) }, worker));

  // Safety net for timing under load: a scenario that failed while others ran gets one
  // more run, alone. It only counts as passed if that run passes, and the summary names
  // it, so a flaky scenario is never hidden. (The flakiness seen while building this
  // runner was a real bug, a claim tab left blank; see CHANGELOG 2.0.0-rc.14.)
  const retried = [];
  if (jobs > 1) {
    for (const r of results.filter((x) => !x.ok)) {
      let again = await run(r.name, e2e, [r.name]);
      console.log(`${again.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(14)} ${String(again.secs).padStart(3)} s  (run again, alone)`);
      // Chromium itself crashing ("Target crashed", thrown inside Playwright) says nothing
      // about the extension: one more try, only for that. A failed check still fails.
      if (!again.ok && /Error: Target crashed/.test(again.out)) {
        again = await run(r.name, e2e, [r.name]);
        console.log(`${again.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(14)} ${String(again.secs).padStart(3)} s  (browser crashed; run once more)`);
      }
      if (again.ok) retried.push(r.name);
      results[results.indexOf(r)] = again;
    }
  }

  for (const extra of ['security', 'popup', 'languages', 'upgrade']) {
    if (only.length && !only.includes(extra)) continue;
    const r = await run(extra, path.join(__dirname, `${extra}.cjs`), []);
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${extra.padEnd(14)} ${String(r.secs).padStart(3)} s`);
    if (!r.ok || process.env.FGC_TEST_VERBOSE) console.log(r.out);
    results.push(r);
  }

  const failed = results.filter((r) => !r.ok);
  for (const r of failed) console.log(`\n----- ${r.name} -----\n${r.out}`);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (retried.length) console.log(`passed only when run again alone: ${retried.join(', ')}`);
  process.exit(failed.length ? 1 : 0);
})();
