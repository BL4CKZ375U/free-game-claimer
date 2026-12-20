# Free Game Claimer

A browser extension for **Chrome** and **Firefox** that finds free game giveaways and adds them to your libraries automatically.

| Store | How giveaways are found | How they're claimed |
|---|---|---|
| Epic Games Store | Epic's public free-games feed (current + upcoming) | Opens the store page → **Get** → **Place Order** |
| Steam | Steam search for 100%-off ("free to keep") games | Adds the free license on the game's store page |
| GOG | GOG catalog (100%-off) + the homepage giveaway banner | Clicks **Add to library** / the giveaway button |
| IndieGala | freebies.indiegala.com | Clicks **Add to library** on each freebie |
| Prime Gaming | gaming.amazon.com (Games tab) | Clicks **Claim** (codes for other stores are saved in History) |

* Choose how often it checks: every hour, 6 h, 12 h, once a day, or only when the browser starts.
* Steam quality filter: skip games under a minimum % of positive reviews or number of reviews.
* Popup with a **Free Games** list (filter by store), claim **History** with an activity log, and **Settings**.
* Uses the logins already in your browser. No passwords are read or stored, and there's no tracking or server: the extension only talks to the store websites.

## Install

Build the two packages (Node 18+ and `zip` required). Prebuilt zips are in `dist/`.

```sh
npm run build
# → dist/chrome, dist/firefox and a zip for each
```

### Chrome, Edge, Brave, Opera
1. Unzip `free-game-claimer-chrome-<version>.zip` (or use `dist/chrome`).
2. Open `chrome://extensions` and turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select the unzipped folder.
4. Pin the extension and open it.

### Firefox (140 or newer)
* **Quick test:** open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select the zip. It's removed again when Firefox restarts.
* **Permanent install:** Firefox only installs signed add-ons for good. Signing is free: create an account on addons.mozilla.org, change `gecko.id` in `tools/build.mjs` to something unique (e.g. `free-game-claimer@yourname`), rebuild, and upload the zip as **"On your own"** (unlisted). Mozilla returns a signed `.xpi` that installs normally.
* Firefox Developer Edition / Nightly can also install the unsigned zip after setting `xpinstall.signatures.required` to `false` in `about:config`.

If Firefox shows **"Allow access to the store websites"** in the popup, click **Grant access**. Without it the extension can't see the stores.

## First run

1. Log in to each store you use, in the same browser (Epic, Steam, GOG, IndieGala, Amazon).
2. Open the popup → **Settings**: turn stores on or off (Prime Gaming is off by default because it needs a Prime membership) and pick a schedule.
3. Click **Check now**.

While claiming, store pages open in a background tab (or a minimized window, see Settings) and close again by themselves.

## Good to know

* **The browser has to be open** for scheduled checks to run.
* **Security checks:** stores sometimes show a captcha. When that happens the tab comes to the front and you get a notification. Solve it and the claim carries on (you have 5 minutes).
* **Not logged in:** you'll see a banner and a notification. After that, automatic claims for that store pause for 12 hours (or until you click **Check now**).
* An item that fails is retried up to 3 times. After that it's marked **Failed** with a **Retry** button.
* Prime Gaming games that come as a code for another store (GOG, Epic, Legacy Games…) are claimed on Amazon, and the code shows up in **History** for you to redeem.
* Store websites change their layouts. If a store stops working, the activity log (History → Activity log) shows where it stopped. The per-store logic lives in `src/content/<store>.js`.
* Automated claiming may go against a store's terms of service. Use it at your own discretion.

## Project layout

```
src/
  background.js        scheduler, claim-tab runner, notifications, badge
  stores.js            finds free games for each store
  shared/constants.js  store list, intervals, default settings
  content/common.js    helpers shared by the page scripts (wait, click, captcha detection)
  content/*.js         one script per store; only acts in tabs the extension opened
  popup/               the popup UI
  icons/
tools/build.mjs        writes the Chrome and Firefox manifests and zips
tools/make_icons.py    regenerates the icons
```
