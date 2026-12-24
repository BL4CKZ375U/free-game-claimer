# Publishing on Microsoft Edge Add-ons

Researched on **24 December 2026** from Microsoft's public documentation, without signing in to anything. Not tried against Microsoft's servers.

**Recommendation: do it.** It's free, an individual account is enough, and the Chrome zip should work as it is. The two costs are a listing text for every one of our 13 languages, and an API key that expires every 72 days.

## What the owner does once

1. **Get an account.** Sign in to [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login) with a personal Microsoft account. A personal GitHub account also works (**Sign-in options → Sign in with GitHub**); Microsoft then creates a Microsoft account linked to it. Work or school accounts don't. [1][2]
2. **Register for the Microsoft Edge program.** There's no fee. [1]
   - **Account type: Individual.** The check is short: mainly whether the publisher name is free. A company account can take days to weeks, with documents and phone calls.
   - **Country and account type can't be changed later**, and a company account can't be switched to an individual one.
   - **Publisher display name** (at most 50 characters) is public. Use the GitHub name if your real name shouldn't appear.
   - Read and accept the developer agreement yourself.
3. **Create the extension by hand.** The API can't create one, and can't change listing texts. [3] Choose **Create new extension**, upload `free-game-claimer-chrome-<version>.zip` from a **final** release, then fill in the pages below.
4. **Submit it.** Certification takes up to 7 business days, for the first version and for updates. [4][5]
5. **Note the product ID** on the **Extension overview** page. It's a GUID, not the ID in the store address. [3]
6. **After it's approved**, create the API key and save the three secrets (see [Automatic updates](#automatic-updates)), and add the store link to the website and README.

## What to fill in

Our texts are in [STORE-LISTING.md](../STORE-LISTING.md), and the images in [docs/store/](../store/). Requirements are from [4].

| Page | Field | Use |
|---|---|---|
| Availability | Visibility, markets | Public, all markets (the defaults) |
| Properties | Category (required) | Entertainment, or the closest offered. The docs don't list the choices |
| Properties | Website, support contact | The homepage and support links from STORE-LISTING.md |
| Properties | Mature content | Off. See the question at the end |
| Privacy | Single purpose, permission reasons, remote code, data usage | The Chrome Web Store answers fit: same questions |
| Privacy | Privacy policy URL | https://bl4ckz375u.github.io/free-game-claimer/privacy/ |
| Listing | Name, short description | Taken from the manifest; can't be edited there |
| Listing | Description, **required for each language in the package** | 250 to 10,000 characters |
| Listing | Logo, **required for each language** | At least 128×128, 300×300 recommended. `icon-128.png` meets the minimum; a 300×300 export would look sharper |
| Listing | Small tile 440×280, large tile 1400×560 (optional) | `promo-small.png`, `promo-marquee.png` |
| Listing | Screenshots, up to 6, 1280×800 or 640×480 (optional) | `screenshot-1.png` to `screenshot-4.png` |
| Listing | Search terms (optional) | At most 7 terms, 30 characters each, 21 words in total |
| Submit | Notes for certification | The draft below |

**Duplicate** copies an image to all languages. There's no such button for descriptions.

### The language gap

The package has 13 languages, so Partner Center should ask for 13 descriptions. We have six: English, German, French, Spanish, Brazilian Portuguese and Japanese. **Missing: Arabic, Italian, Korean, Polish, Russian, Turkish and Simplified Chinese.**

Write the seven missing ones, checked by native speakers. Partner Center also has a **Remove** button per language, but the docs don't say whether it works for a language that's in the package. Pasting English under another language goes against policy 1.7, which wants the description in each declared language. [6]

The same policy says to state the limits of a translation. The popup is in English only, so add this line to every translated description, in that language: *"The extension's own window and notifications are in English."*

### Notes for certification (draft)

> Free Game Claimer lists free giveaways on game stores and, if the user turns that on, claims them in the user's own signed-in session.
>
> To test without an account: open the popup and click "Check now". The current Epic and Steam giveaways are listed. "Claim automatically" is off by default.
>
> Claiming needs the tester's own account on a store. We can't provide a shared test account, because the stores tie accounts to one person and ask for security checks on new devices. Without a login, "Claim now" reports that the store needs a login.
>
> The code isn't minified, bundled or obfuscated. Source: https://github.com/BL4CKZ375U/free-game-claimer. No data is sent anywhere but the stores themselves. There is no remote code.

Policy 1.3.1 wants a test account, or a clear reason why there is none. [6]

## Does our Chrome zip work as it is?

**Expected yes, from the docs and our manifest. Nobody has loaded it in Edge for this research.**

| Point | Microsoft says | Ours |
|---|---|---|
| APIs | `action`, `alarms`, `i18n`, `notifications`, `permissions`, `runtime`, `scripting`, `storage`, `tabs`, `windows` are supported [7] | All we use |
| `update_url` | Must be removed [8] | Never had one |
| "Chrome" in name or description | Must be rebranded [8] | In neither, in any of the 13 languages |
| `name`, `description`, `default_locale` | Languages are found through `__MSG_…__` references [4] | Already done that way |
| Service worker | The supported background type [9] | Used |
| `minimum_chrome_version`, `version_name` | Both in the list of supported fields [9] | `116`; a final version such as `2.0.2` |
| Version | Must go up with each package [5] | Same rule as the other stores |

Differences to know about:

- **It's a separate extension with its own ID.** People who loaded the zip by hand, or installed from the Chrome Web Store in Edge, don't move over, and their history stays with the old copy.
- **The "Rate" card** treats every non-Firefox browser as Chrome (`REVIEW_URL` in `src/popup/popup.js`). Edge users would be sent to the Chrome Web Store. Fix that before turning the card on in an Edge release.
- **Edge for Android:** the API list has no Android support for `windows`. Our code checks that it exists first. Don't promise Android until someone has tried it.

## Review rules that could bite

From the [developer policies](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies), updated 13 August 2026. [6]

| Rule | Risk for us | What to do |
|---|---|---|
| **Bots** ("Building quality products"): no extension that "performs automated actions to manipulate a platform's features" | **The main risk.** The examples are spam and fake engagement, which we don't do, but a reviewer could read it broadly | Say in the notes that it acts only in the user's own account, that automatic claiming is off by default, and that it never solves security checks |
| **2.8**: follow laws and Microsoft's terms; no exploiting of Microsoft systems | Prime codes for Microsoft games are only shown. Redeeming them automatically (an idea in the roadmap) would act on a Microsoft site | Think again about that feature before building it for Edge |
| **1.1.2**: no name or icon similar to other extensions; must not reference other browsers | **Another extension has nearly the same name**, "Free Game Claimer for Steam & Epic". We found no Edge listing for it, but couldn't rule one out. Our listing text, screenshots and small tile name no other browser | Search Edge Add-ons for the name before submitting |
| **1.5.2**: the privacy policy should mainly refer to Microsoft Edge, not other browsers | Ours says "Chrome grants access per site" in the Amazon paragraph | Say "the browser" there |
| **1.1.4**: search terms must be relevant, at most 7 | This is where keyword stuffing would show. We found no rule about store names in a row like Chrome's, but keep to ours | Suggested: `free games`, `game giveaways`, `claim free games` |
| **1.6**: only permissions needed now, none for the future | Fine: optional sites are asked for when a store is switched on | Keep a reason ready for `www.amazon.com` |
| **1.1.7**: no obfuscated code | Fine | |
| **1.2.4**: updates only through Partner Center | Fine: no updater of our own | |

Appeals go through the support form linked in the policies.

## Automatic updates

The Update REST API can upload a package and submit it. It can't create the extension or edit the listing. [3][10]

### The key

In Partner Center: **Microsoft Edge → Publish API → Enable** (the new experience) **→ Create API credentials**. Copy the client ID and the API key straight away. [3]

**An API key lasts 72 days.** Microsoft announced this in September 2024 and repeated it in January 2025, and says it emails you before a key expires. [11][12] The current API page only says that each key shows its expiry date, so trust the date in Partner Center.

| Secret | Value |
|---|---|
| `EDGE_PRODUCT_ID` | the product ID (GUID) |
| `EDGE_CLIENT_ID` | the client ID |
| `EDGE_API_KEY` | the API key: replace it before it expires |

If more than 72 days pass between releases, the key will always be out of date. The simplest habit is to make a new key just before a final release. An expired key fails only the Edge job.

### The calls

Host: `https://api.addons.microsoftedge.microsoft.com`. Headers: `Authorization: ApiKey <key>` and `X-ClientID: <client ID>`.

| Step | Request | Answer |
|---|---|---|
| Upload | `POST /v1/products/<product>/submissions/draft/package`, `Content-Type: application/zip`, the zip as body | `202`, operation ID in the `Location` header |
| Upload status | `GET /v1/products/<product>/submissions/draft/package/operations/<operation>` | `status`: `InProgress`, `Succeeded` or `Failed` |
| Publish | `POST /v1/products/<product>/submissions`, with the notes as body | `202`, operation ID in `Location` |
| Publish status | `GET /v1/products/<product>/submissions/operations/<operation>` | As above, with an `errorCode` |

The path says `v1` for version 1.1 of the API too; the headers make the difference. The old version with access tokens ended on 10 January 2025. [12]

Error codes to expect: `InProgressSubmission` (the last version is still in review), `NoModulesUpdated` (nothing new), `SubmissionValidationError` (often a listing field to fix by hand), and HTTP `401` (wrong or expired key). [10]

**Unclear in the docs:** the guide calls the notes "JSON", but its example, `{ "notes"="text value" }`, isn't valid JSON, and the reference page calls them plain text. The draft sends valid JSON, `{"notes": "…"}`. Check this on the first real run.

### Draft job for `release.yml`

It goes next to the other store jobs. It uses plain Node (no packages) and the same two GitHub actions as the other jobs. **The script was run against a local imitation of the API, never the real one.**

```yaml
  edge-add-ons:
    needs: build
    if: needs.build.outputs.prerelease == 'false'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions: {}
    env:
      EDGE_PRODUCT_ID: ${{ secrets.EDGE_PRODUCT_ID }}
      EDGE_CLIENT_ID: ${{ secrets.EDGE_CLIENT_ID }}
      EDGE_API_KEY: ${{ secrets.EDGE_API_KEY }}
      VERSION: ${{ needs.build.outputs.version }}
    steps:
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - uses: actions/download-artifact@v8
        with:
          name: dist
      - name: Upload and submit for review
        run: |
          if [ -z "$EDGE_PRODUCT_ID" ] || [ -z "$EDGE_CLIENT_ID" ] || [ -z "$EDGE_API_KEY" ]; then
            echo "::notice::Edge Add-ons secrets are not set: skipped. See docs/PUBLISHING.md."
            exit 0
          fi
          node --input-type=module <<'JS'
          import { readFileSync } from 'node:fs';
          const { EDGE_PRODUCT_ID, EDGE_CLIENT_ID, EDGE_API_KEY, VERSION } = process.env;
          const host = process.env.EDGE_API || 'https://api.addons.microsoftedge.microsoft.com';
          const base = `${host}/v1/products/${EDGE_PRODUCT_ID}/submissions`;
          const auth = { Authorization: `ApiKey ${EDGE_API_KEY}`, 'X-ClientID': EDGE_CLIENT_ID };
          const wait = Number(process.env.EDGE_WAIT_MS || 5000);
          const fail = (message) => { console.log(`::error::Edge Add-ons: ${message}`); process.exit(1); };

          async function call(what, url, options = {}) {
            const res = await fetch(url, { ...options, headers: { ...auth, ...options.headers }, signal: AbortSignal.timeout(300_000) })
              .catch((e) => fail(`${what}: ${e.message}`));
            if (res.status === 401) fail(`${what}: not authorized. The API key has probably expired (72 days). Create a new one in Partner Center, update EDGE_API_KEY and run the release again.`);
            if (!res.ok) fail(`${what}: HTTP ${res.status} ${(await res.text()).slice(0, 500)}`);
            return res;
          }

          // Sends the request, then waits until Microsoft has finished working on it.
          async function run(what, url, statusUrl, headers, body) {
            const res = await call(what, url, { method: 'POST', headers, body });
            const operation = (res.headers.get('location') || '').split('/').pop();
            if (!operation) fail(`${what}: no operation ID in the answer`);
            for (let i = 0; i < 60; i++) {
              const s = await (await call(`${what} status`, `${statusUrl}/${operation}`)).json();
              if (s.status === 'Succeeded') return console.log(`${what}: done`);
              if (s.status !== 'InProgress') fail(`${what}: ${s.errorCode || 'failed'}: ${s.message || ''} ${JSON.stringify(s.errors ?? '')}`);
              await new Promise((r) => setTimeout(r, wait));
            }
            fail(`${what}: no result in time. Check Partner Center.`);
          }

          const repo = 'https://github.com/BL4CKZ375U/free-game-claimer';
          const notes = `Version ${VERSION}. Changes: ${repo}/releases/tag/v${VERSION}. Source: ${repo}. `
            + 'Listing giveaways needs no login. Claiming needs your own account on a store.';
          await run('upload', `${base}/draft/package`, `${base}/draft/package/operations`,
            { 'Content-Type': 'application/zip' }, readFileSync(`dist/free-game-claimer-chrome-${VERSION}.zip`));
          await run('publish', base, `${base}/operations`,
            { 'Content-Type': 'application/json' }, JSON.stringify({ notes }));
          console.log("Submitted. Microsoft's review takes up to 7 business days.");
          JS
```

If the upload works but publishing fails, for example because the last version is still in review, the new package stays as a draft: submit it by hand in Partner Center. The docs don't say whether the same version can be uploaded twice, so running the job again may fail.

## Open questions

- Can a language that's in the package be left out of the listing?
- Does Partner Center accept `version_name`? The field is documented, but we haven't uploaded a package.
- Would a reviewer want the **Mature content** box ticked, because giveaways can include adult-rated games? Steam games with nudity or sexual content are skipped by default, and the popup shows cover images only.
- Which form of the publish notes does the API really accept?

## Sources

All read on 24 December 2026. The date is Microsoft's own "updated" date.

1. [Register as a Microsoft Edge extension developer](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/create-dev-account) (2 September 2026)
2. [Sign in to Partner Center using a GitHub account](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/github) (12 August 2026)
3. [Use the REST API to update an extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/using-addons-api) (2 September 2026)
4. [Publish a Microsoft Edge extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension) (23 November 2026)
5. [Update a Microsoft Edge extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/update-extension) (12 August 2026)
6. [Developer policies for the Microsoft Edge Add-ons website](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies) (13 August 2026)
7. [Supported APIs](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support) (12 August 2026)
8. [Port a Chrome extension to Microsoft Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/port-chrome-extension) (12 August 2026)
9. [Manifest file format](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/manifest-format) (12 June 2026)
10. [REST API reference](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/addons-api-reference) (2 September 2026)
11. [Edge blog: the new Publish API](https://blogs.windows.com/msedgedev/2024/09/30/enhanced-security-for-extensions-with-new-publish-api/) (30 September 2024)
12. [Edge blog: Publish API next steps](https://blogs.windows.com/msedgedev/2025/01/08/enhanced-security-for-extensions-with-publish-api-next-steps/) (8 January 2025)
