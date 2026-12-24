# Running it on a server (Docker)

Researched on **24 December 2026** from public pages and this repo's code. **No container was built or run**: Docker is installed on the PC used, but wasn't running, and we didn't start it. Everything marked *untested* is a reasoned expectation.

## Recommendation: document only, for now

The design is sound and small: the extension stays unchanged, and about 100 lines around it put a normal Chromium in a container. A prototype is in [tools/prototypes/server/](../../tools/prototypes/server/). Don't announce it or publish an image yet, for three reasons:

1. **It may not claim much from Epic.** A similar Docker project has had an open captcha problem with Epic since 2023. [1] We won't hide automation to get around that.
2. **It can't call you.** A security check waits 10 minutes, and its notification stays inside the container's browser.
3. **It's a logged-in browser with a web page in front.** That's a bigger risk for the user than the extension itself, and a mistake in setup exposes their store accounts.

**Decide after a trial at home:** one person runs the prototype for two to three weeks with their own accounts. If most Epic claims go through without a security check, build it properly. If not, close the roadmap item with a link to this page.

## The design

```
your browser ── localhost:6080 (password) ──► noVNC ──► virtual screen
                                                          └─ Chromium, normal window
                                                              ├─ /extension  dist/chrome, read-only
                                                              └─ /data       profile: logins, settings, history
```

### Which Chromium, and which flags

- **Branded Chrome can't be used.** Since version 137 it ignores `--load-extension`. Google's announcement says Chromium and Chrome for Testing keep it. [2] Playwright's docs say Edge dropped its flag too, and point to the bundled Chromium. [3]
- **Choice: Debian's `chromium` package.** It isn't a branded build, gets Debian's security updates (156.0.8078.159 in stable when checked), and exists for amd64 and arm64. [4] Chrome for Testing and Playwright's Chromium are meant for tests, and need someone to follow their versions by hand.
- **A trap:** Debian's launcher script limits which extensions may run to those named in the `CHROMIUM_FLAGS` variable. With `--load-extension` on the command line only, the extension could be blocked. [5] The prototype uses the variable.
- **The extension's folder must keep its path**, because an unpacked extension's ID, and so its saved data, comes from it. `tests/upgrade.cjs` relies on the same thing.
- **Fallback if the flag goes away in Chromium too:** open `chrome://extensions` in the container's browser once and use **Load unpacked**.

### A normal window on a virtual screen, not headless

The new headless mode runs extensions, and our tests use it. But the user has to log in, answer the **Allow all** permission prompt and solve security checks, and that needs a window they can see and click. So: a virtual screen (TigerVNC's `Xtigervnc`, which is both the screen and the VNC server), a small window manager so claim windows can be minimized and brought forward, and noVNC to show it in a web page.

### Keeping the logins safe on disk

**They aren't encrypted, and we should say so plainly.** On Linux, Chromium normally keeps its key in the desktop's keyring. A container has none, so it uses the `basic` store, which Chromium's docs call plain text for passwords. [6] We assume the same goes for login cookies. Adding a keyring wouldn't help, since its password would have to sit next to it.

What does help:

- a named Docker volume, not a folder in the repo or a synced directory
- a profile folder only the container's user can read
- disk encryption on the host, and leaving the volume out of unencrypted backups
- never saving passwords in that browser: log in, and let the session cookie do the rest

### Notifications and "needs you"

| Option | Third party? | Verdict |
|---|---|---|
| Notifications inside the container's browser | No | What the prototype has. You only see them when you look. We expect Chromium to draw them itself when there's no desktop service (*untested*) |
| A small watcher that notices the **⚠** the extension already puts in a tab's title, and sends one fixed line to an address **the user** sets, such as their own ntfy or Gotify | Only if the user picks one | **The right next step** if this gets built. It's outside the extension, so the extension and its CSP stay unchanged. Off by default, and it sends no game or account names |
| Sending from the extension itself | Would need a new host in `connect-src` | No. It breaks the promise in PRIVACY.md |
| A list of push services, as other projects have | Yes | No |

### Updates

- **Extension:** replace the files in the same folder and restart. Settings and history should stay, as in the upgrade test, which does this outside Docker.
- **Chromium:** it can't update itself in a container. The user has to rebuild the image, at least monthly. **An out-of-date browser with logins in it is a real risk**, and most people forget. A published image would move that duty to us: a scheduled rebuild for every Chromium security update.

### Memory and disk

Not measured. One comparable project advises a 2 GB limit, because Chromium processes can grow out of control. [7] The prototype sets 2 GB, plus 1 GB of shared memory, because Docker's 64 MB default is too small for Chromium. Chromium alone takes about 320 MB on disk. [4] The browser runs all the time, unlike scripts that start, claim and stop. A device with 1 GB of memory is too small.

### Where it runs

| Host | Expectation (all *untested*) |
|---|---|
| Linux PC or mini server, amd64 | The best fit |
| Ubuntu 23.10 or later | May block Chromium's sandbox: Ubuntu restricts user namespaces. [8] We found no clear source on whether that applies inside Docker |
| Windows, Mac (Docker Desktop) | Should work, also on Apple chips through the arm64 package. Little point: the normal extension already runs there |
| NAS (Synology, QNAP, Unraid) | Depends on the model: needs 64-bit, enough memory, and a kernel that allows user namespaces. Some NAS apps can't set a custom seccomp file |
| Raspberry Pi 4 or 5, 64-bit system, 4 GB or more | Should work, slowly |
| 32-bit ARM | Not supported |

### Rented servers, Cloudflare and the stores

Stores and Cloudflare judge the connection as well as the browser. Addresses of data centres are commonly trusted less than home ones, so expect more security checks and some outright refusals. We have no measurements for our stores.

Home isn't a guarantee either. In the other project's Epic issue, the reports come from home setups such as Unraid, Proxmox and a Raspberry Pi. People there blame the address, the container's browser setup, or both, and solving one check often didn't prevent the next. [1]

**What we don't do:** stealth plugins, patched browsers, faked fingerprints, captcha-solving services, or advice to switch address to get past a block. If a store says no, the answer is to use the normal extension on a normal computer. The daily **Store check** shows whether a store changed for everyone.

Two more points for the user: some stores tie giveaways and prices to the country you connect from, so a server abroad sees that country's games. And a login from a new place can trigger the store's "new device" mail.

### Security of the page

Anyone who gets past it can use the store accounts, including saved payment methods. The prototype's defaults:

| Risk | What it does |
|---|---|
| Others on the network or internet open the page | The port is bound to `127.0.0.1`. Another device needs an SSH tunnel |
| A website in the user's own browser connects to `localhost:6080` | A password is required. There's no default one: Compose refuses to start without it |
| Guessing the password | TigerVNC blocks a client after 5 wrong tries, for a while. **VNC uses only the first 8 characters**, so the script insists on exactly 8 random ones. That's fine behind localhost, and **not enough for the internet** |
| Someone listens in | The page is plain HTTP. On localhost or through SSH that's fine; anywhere else it isn't |
| A hostile page breaks out of Chromium | Chromium's sandbox stays on, the user isn't root, all capabilities are dropped, and privileges can't be gained |

**About the sandbox.** Docker's default system-call filter (seccomp) blocks the calls Chromium's sandbox needs. [9] Many images answer with `--no-sandbox`, `seccomp=unconfined` or `SYS_ADMIN`. The prototype adds four calls (`clone`, `unshare`, `setns`, `chroot`) to Docker's own filter instead. Playwright documents the same approach with the first three [10]; `chroot` is added because we drop all capabilities, and Docker's filter then blocks it. The cost is that programs in the container can create user namespaces, which has been a way to reach kernel bugs. We think that's better than a browser without its sandbox. If the sandbox can't start, Chromium should refuse to run, and that's intended.

## Other projects

Ideas only; no code was copied. Read from their public pages.

| Project | Licence | How it works | Worth noting |
|---|---|---|---|
| [vogler/free-games-claimer](https://github.com/vogler/free-games-claimer) | AGPL-3.0 | Scripts drive Playwright's Firefox on a virtual screen; noVNC on port 6080; notifications through Apprise | "No password used by default", and no non-root user in the Dockerfile. We do both differently. Its README advises running Epic outside Docker because of captchas |
| [claabs/epicgames-freegames-node](https://github.com/claabs/epicgames-freegames-node) | MIT | Epic only. Scheduled runs; you log in with a device code through a small web page; many notification services | Runs only when needed, which saves memory. Needs a reachable page for the login |
| [linuxserver/docker-chromium](https://github.com/linuxserver/docker-chromium) | GPL-3.0 | A general Chromium desktop in a web page, amd64 and arm64 | Not a claimer. No login by default, and its page includes a terminal with root rights, so it isn't a safe base for logged-in stores |

What ours adds: the same extension people already use, with its library check and its rule never to confirm a paid checkout. What it lacks: running only when needed, and reaching your phone.

## Effort

| Step | Size |
|---|---|
| First run of the prototype, and fixing what breaks | Small |
| Trial at home with real accounts | Two to three weeks of waiting, little work |
| If it goes on: the **⚠** watcher, a health check, a user guide | Medium |
| If we publish an image: builds for two platforms, rebuilds for every Chromium update, licence notices for the bundled programs, support questions | **Large, and it never ends.** Better to let people build it themselves |

## Open questions

1. Does Chromium's sandbox start with this filter on Docker Desktop, plain Debian, and Ubuntu 24.04 or later?
2. Do site permissions given with **Allow all** survive a restart when the extension is loaded by flag? The upgrade test shows that saved data does, but it grants every site up front.
3. Does Chromium report an "install" at every start for an extension loaded by flag? Then a check would run 10 minutes after each restart. Harmless, but good to know.
4. How often does Epic ask for a security check from a home address?
5. How much memory does it use after a week?

## Sources

All read on 24 December 2026.

1. [vogler/free-games-claimer issue 183](https://github.com/vogler/free-games-claimer/issues/183), opened August 2023, still open
2. [Google's announcement on `--load-extension`](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/1-g8EFx2BBY), April 2025
3. [Playwright: Chrome extensions](https://playwright.dev/docs/chrome-extensions)
4. [Debian: chromium package](https://packages.debian.org/stable/chromium)
5. [Debian's launcher script](https://salsa.debian.org/chromium-team/chromium/-/blob/master/debian/scripts/chromium) (development branch; stable's may differ)
6. [Chromium: password storage on Linux](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/linux/password_storage.md)
7. [claabs/epicgames-freegames-node README](https://github.com/claabs/epicgames-freegames-node)
8. [Chromium: AppArmor user namespace restrictions](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md)
9. [Docker: seccomp](https://docs.docker.com/engine/security/seccomp/) and its [default profile](https://github.com/moby/profiles/blob/main/seccomp/default.json)
10. [Playwright: Docker](https://playwright.dev/docs/docker) and its [seccomp profile](https://github.com/microsoft/playwright/blob/main/utils/docker/seccomp_profile.json)

TigerVNC: [Xtigervnc](https://manpages.debian.org/trixie/tigervnc-standalone-server/Xtigervnc.1.en.html) (blocking after 5 tries) and [tigervncpasswd](https://manpages.debian.org/trixie/tigervnc-tools/tigervncpasswd.1.en.html) (8 characters).
