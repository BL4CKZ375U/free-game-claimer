// Runs every mocked end-to-end scenario, then the security checks.
// Usage: npm test [-- <scenario> ...]   (FGC_TEST_JOBS=n to change parallelism)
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

function run(name, file, args) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(node, [file, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);
    child.on('close', (code) => {
      clearTimeout(timer);
      const secs = Math.round((Date.now() - started) / 1000);
      resolve({ name, ok: code === 0, secs, out });
    });
  });
}

(async () => {
  const results = [];
  const queue = [...scenarios];
  const worker = async () => {
    while (queue.length) {
      const name = queue.shift();
      const r = await run(name, e2e, [name]);
      console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${name.padEnd(14)} ${String(r.secs).padStart(3)} s`);
      results.push(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, scenarios.length) }, worker));

  if (!only.length || only.includes('security')) {
    const r = await run('security', path.join(__dirname, 'security.cjs'), []);
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${'security'.padEnd(14)} ${String(r.secs).padStart(3)} s`);
    if (!r.ok || process.env.FGC_TEST_VERBOSE) console.log(r.out);
    results.push(r);
  }

  const failed = results.filter((r) => !r.ok);
  for (const r of failed) console.log(`\n----- ${r.name} -----\n${r.out}`);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
