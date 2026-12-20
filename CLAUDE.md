# Working on this repo

## Versioning and changelog (always)
- Every change that touches the extension (`src/`, `tools/build.mjs`, the manifest) or its docs gets a line in `CHANGELOG.md`.
  - Use Keep a Changelog sections: Added / Changed / Fixed / Removed / Security.
  - Put it under `## [Unreleased]` while work is in progress.
- Before handing out a build (sending a zip, asking someone to test), cut a version:
  1. Bump `version` in `package.json` (SemVer).
     - Release candidates: `X.Y.Z-rc.N`, with N one higher than the last.
     - After a release: PATCH for fixes, MINOR for features, MAJOR for breaking changes.
  2. Move the Unreleased notes into `## [<version>] — <YYYY-MM-DD>`.
  3. Run `npm run build`. It fails if the changelog entry is missing.
- Don't reuse or skip versions. Never publish a GitHub release or tag unless the owner asks.

## Checks before committing
- `node --check` on changed JS.
- `npm run build`.
- `npx web-ext lint -s dist/firefox`. Expect 0 errors and 0 warnings.
- Keep the security model in PRIVACY.md intact:
  - the CSP `connect-src` lock
  - `isStoreUrl` checks
  - same-origin `FGC.pageFetch`
  - no cookies on background requests except the existing library checks
