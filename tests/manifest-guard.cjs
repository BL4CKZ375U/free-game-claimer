// Fails when a build asks for more than tests/manifest-baseline.json allows:
// - a new required permission or host: Chrome disables the extension for every existing
//   user on update until they accept the new warning;
// - a new optional host, or a new host in the CSP's connect-src (the network lock in
//   PRIVACY.md): every place the extension can talk to must be a deliberate change.
// To allow one on purpose, update the baseline in the same commit and say why.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const base = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest-baseline.json'), 'utf8'));
let failed = 0;

const connectSrc = (m) =>
  ((m.content_security_policy?.extension_pages || '').match(/connect-src ([^;]*)/)?.[1] || '').trim().split(/\s+/).filter(Boolean);

for (const browser of ['chrome', 'firefox']) {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', browser, 'manifest.json'), 'utf8'));
  const got = {
    permissions: m.permissions || [],
    host_permissions: m.host_permissions || [],
    optional_permissions: m.optional_permissions || [],
    optional_host_permissions: m.optional_host_permissions || [],
    connect_src: connectSrc(m),
  };
  for (const [key, list] of Object.entries(got)) {
    const extra = list.filter((x) => !(base[key] || []).includes(x));
    if (extra.length) {
      failed++;
      console.log(`FAIL  ${browser}: new ${key}: ${extra.join(', ')}`);
    }
  }
  if (!m.content_security_policy?.extension_pages?.includes('connect-src')) {
    failed++;
    console.log(`FAIL  ${browser}: the CSP has no connect-src lock`);
  }
}
console.log(failed ? `manifest guard: ${failed} problem(s). See tests/manifest-guard.cjs.` : 'manifest guard: PASS (nothing beyond the baseline)');
process.exit(failed ? 1 : 0);
