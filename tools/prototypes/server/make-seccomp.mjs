// Writes seccomp.json: Docker's default system-call filter plus what Chromium's own
// sandbox needs. Chromium then runs sandboxed without root, extra capabilities or
// "seccomp=unconfined". Downloads nothing: you give it Docker's file (see README.md).
// Usage: node make-seccomp.mjs docker-default-seccomp.json
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('Usage: node make-seccomp.mjs <Docker\'s default.json>');
const profile = JSON.parse(readFileSync(file, 'utf8'));

// Only extend a filter that blocks by default, or the result would protect nothing.
if (profile.defaultAction !== 'SCMP_ACT_ERRNO' || !Array.isArray(profile.syscalls) || profile.syscalls.length === 0) {
  throw new Error(`${file} doesn't look like Docker's default seccomp profile`);
}

profile.syscalls.unshift({
  comment: "Chromium's sandbox: create user namespaces, and chroot inside them",
  names: ['clone', 'unshare', 'setns', 'chroot'],
  action: 'SCMP_ACT_ALLOW',
});

const out = new URL('seccomp.json', import.meta.url);
writeFileSync(out, JSON.stringify(profile, null, 2) + '\n');
console.log('Wrote seccomp.json');
