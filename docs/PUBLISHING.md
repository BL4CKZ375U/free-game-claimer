# Publishing

A release is one tag push. GitHub Actions then runs every check, creates the GitHub release with both zips, and submits the new version to the Chrome Web Store and to addons.mozilla.org (AMO). Both stores review a version before users get it: usually hours to a few days.

Before the first automatic release, each store needs a one-time setup.

## What a release produces

| Where | What | Who it's for |
|---|---|---|
| GitHub release | `loot-magpie-chrome-<version>.zip` | Chrome, Edge, Brave and other Chromium browsers. Unzip it, then go to `chrome://extensions`, turn on Developer mode and click **Load unpacked**. This zip is also the Chrome Web Store upload. |
| GitHub release | `loot-magpie-firefox-<version>.zip` | Firefox: load it temporarily from `about:debugging`. A permanent install needs Mozilla's signature, so most people should install from AMO. |
| Chrome Web Store | the same Chrome zip, after Google's review | Everyone on Chrome, with automatic updates |
| AMO | the same Firefox files, signed by Mozilla after review | Everyone on Firefox, with automatic updates |

Release candidates (`-rc.N`) get a GitHub pre-release only. The stores accept numeric versions only (`2.0.0`), so only final versions are sent to them.

## One-time setup: the website

The store listings link to a website on GitHub Pages: https://bl4ckz375u.github.io/loot-magpie/. It has the landing page, the privacy policy (from PRIVACY.md), a support section and the changelog (from CHANGELOG.md).

1. The repo must be **public**: free GitHub Pages doesn't serve private repos.
2. In the repo, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Go to **Actions → Pages → Run workflow** once. After that it republishes whenever the site, PRIVACY.md or CHANGELOG.md changes on `main`.
4. When a store listing is live, put its link in `site/links.json` (`chrome`, `firefox`). The install buttons then point to the store. Until then the site says the store is still reviewing it.

`npm run site` builds it locally into `_site/`.

## One-time setup: Chrome Web Store

1. **Create the listing by hand, once.** The store's API can only update an item that already exists.
   1. In the [developer dashboard](https://chrome.google.com/webstore/devconsole), click **New item** and upload `loot-magpie-chrome-<version>.zip` from a GitHub release (or from `npm run build`).
   2. Fill in the **Store listing** and **Privacy practices** tabs from [STORE-LISTING.md](STORE-LISTING.md), with the images in [docs/store/](store/).
   3. Submit it for review.
2. **Note two IDs.**
   - The **extension ID**: the 32-letter ID on the item's page in the dashboard.
   - Your **publisher ID**: it's in the dashboard's address, or on its account page.
3. **Create API access.** Follow [chrome-webstore-upload-keys](https://github.com/fregante/chrome-webstore-upload-keys) to get a **client ID**, a **client secret** and a **refresh token**. It takes about 10 minutes: you create a Google Cloud project, enable the Chrome Web Store API and create an OAuth client.
4. **Save them as GitHub secrets.** In the repo, go to **Settings → Secrets and variables → Actions → New repository secret**:

   | Secret | Value |
   |---|---|
   | `CWS_EXTENSION_ID` | the extension ID |
   | `CWS_PUBLISHER_ID` | your publisher ID |
   | `CWS_CLIENT_ID` | the OAuth client ID |
   | `CWS_CLIENT_SECRET` | the OAuth client secret |
   | `CWS_REFRESH_TOKEN` | the refresh token |

## One-time setup: Firefox (addons.mozilla.org)

1. **Create a developer account.** Sign in at [addons.mozilla.org](https://addons.mozilla.org/developers/) with a Mozilla account, and accept the developer agreement.
2. **Submit the first version by hand.**
   1. Go to **Submit a New Add-on → On this site**.
   2. Upload `loot-magpie-firefox-<version>.zip`.
   3. AMO may ask for source code. Answer **No**: nothing is minified or bundled.
   4. Fill in the listing from [STORE-LISTING.md](STORE-LISTING.md): summary, description, category, MIT license and privacy policy. Add the screenshots from [docs/store/](store/).
   5. The add-on's ID comes from the manifest: `loot-magpie@bl4ckz375u.github.io`. AMO identifies the add-on by it, so it must never change again. (It changed once, with the new name in 2.2.1, before Firefox had any users.) An ID that AMO doesn't know yet gets a new listing on the next release: `tools/amo-metadata.mjs` sends its name, texts, links and category.
3. **Create API keys.** In the Developer Hub, go to **Tools → Manage API Keys** ([direct link](https://addons.mozilla.org/developers/addon/api/key/)) and generate credentials.
4. **Save them as GitHub secrets:**

   | Secret | Value |
   |---|---|
   | `AMO_API_KEY` | the **JWT issuer** (looks like `user:12345:678`) |
   | `AMO_API_SECRET` | the **JWT secret** |

Until a store's secrets are set, the release workflow skips that store with a notice. The GitHub release is still made.

## Releasing a version

1. Make sure `CHANGELOG.md` has a section for the version, and that `package.json` has the version. The usual versioning rules apply.
2. Commit and push to `main`, and wait for CI to pass.
   - Before submitting to Chrome, compare the dashboard's description, in **every** language, with [STORE-LISTING.md](STORE-LISTING.md). A release uploads only the package: the old description stays and is reviewed again. 2.1.0 was rejected for a line that was corrected here but not in the dashboard. Fixing that needs no new version: edit the text and submit again.
3. Start the release, either way:
   - **On GitHub:** go to **Actions → Release → Run workflow**, and enter the version (`2.0.1` or `v2.0.1`; both work). The workflow creates the tag on the newest commit of `main` whose `package.json` has that version, so you can release a version even after `main` has moved on. If files in `.github/workflows/` have changed since that commit, GitHub refuses the tag ("without `workflows` permission"): push it from a terminal instead, with `git tag v2.0.1 <commit>`.
   - **From a terminal:**

     ```sh
     git tag v2.0.0
     git push origin v2.0.0
     ```
4. Watch **Actions → Release**. It runs the checks (about 5 minutes), creates the release, then submits to both stores.
5. Each store emails you when its review is done. Users get the update automatically after that. When Chrome approves it, set `chromeVersion` in `site/links.json` to that version: until then the website says the update is still in review.

If a store step fails, for example because a secret was wrong, fix the cause and run **Actions → Release → Run workflow** with the same tag. An existing tag isn't moved: the checks and the store submissions run again for it, and the GitHub release is kept with its files replaced.

## Staged Chrome rollout and rollback

A staged rollout gives an update to a small share of Chrome users first, so a bad version reaches few people. Facts checked in December 2026 against Google's pages on [updating](https://developer.chrome.com/docs/webstore/update), [rolling back](https://developer.chrome.com/docs/webstore/rollback) and the [store API](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items/setPublishedDeployPercentage).

**The percentage only applies once there are enough users.** Google offers it only for updates to an item with more than 10,000 seven-day active users. Until then every update goes to everyone, and the safety net is a release candidate tested by hand, then the rollback below, which has no user minimum in Google's docs.

### Rolling out to 10% first (over 10,000 users only)

1. Release as usual. The release workflow sets no percentage, so the store uses the one saved in the dashboard. Check it before the review finishes: the field is locked while a version is in review.
2. If it isn't 10%, open the item in the [developer dashboard](https://chrome.google.com/webstore/devconsole) and, on its **Store listing** page, choose **⋮ → Cancel review**. The version becomes a draft again. On the **Distribution** tab, set **Percentage rollout** to 10, then submit it for review again.
3. Once it's published, wait two or three days and watch:
   - new [problem reports](https://github.com/BL4CKZ375U/loot-magpie/issues), and issues labelled `alert` (several people with the same problem);
   - the store's reviews and support tab, and the uninstall numbers in the dashboard;
   - **Actions → Store check**, to tell a store's own change from a bug in the new version.
4. If all is well, raise it on the **Package** tab (**Published to a percentage of users**), for example to 50%, then 100% a few days later. This needs no new review.

Good to know:

- The percentage can only go up. To stop a bad version, roll back or publish a fix.
- Only one partial rollout runs at a time. Publishing another version stops the earlier one from reaching more users.
- After a version was taken down or got a warning, the next one must go to 100%.
- The pinned `chrome-webstore-upload-cli` 4.0.2 has `--deploy-percentage 10` for submitting a version. It has no command to raise the percentage later: use the dashboard. The release workflow doesn't use the option.

### Rolling back (any number of users)

1. In the dashboard, open **Build → Package** and click **Roll back to previous version**.
2. Enter a **new, higher version number** and a reason. The store publishes the old files again under that number: going back from `2.1.0` to `2.0.1` can be published as `2.1.1`.
3. It needs no review and is live in the store within about a minute. Browsers then pick it up with their normal update check.
4. The number is now used, so the fix needs a higher one (here `2.1.2`). Note the rollback in `CHANGELOG.md`.

What to expect:

- During a partial rollout, it goes back to the last version that was at 100%.
- A version waiting for review or for publishing is discarded, and has to be submitted again.
- Rolling back twice returns to the version you left: it switches between the last two.
- The old version has to work with data the new one saved. Test that before a release that changes saved data, and again before rolling back.
- It changes the Chrome Web Store only. Firefox and the GitHub release need their own fix.

## Notes

- **Store reviews:** the extension automates actions on other companies' sites, with the user's own logins. Reviewers may ask about it. The [privacy policy](../PRIVACY.md) and the permission justifications explain what it does. Each store's own terms are the user's responsibility; the README says so.
- **Versions only go up:** both stores refuse a version number they've seen before, so a re-released fix needs a new version (`2.0.1`).
- **Never change the Firefox add-on ID.** AMO and Firefox identify the add-on by it, and a new ID would be a separate add-on with no automatic updates for existing users.
