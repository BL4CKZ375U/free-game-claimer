# Server mode (prototype)

> **Unpublished and untested.** Docker wasn't running where this was written, so the image has never been built or started. Expect to fix something on the first run. Background and the recommendation: [docs/research/server-mode.md](../../../docs/research/server-mode.md).

The normal extension, unchanged, in a real Chromium inside a container. You see that browser on a password-protected page, where you log in to the stores and solve security checks yourself. It doesn't hide that it's automated, and doesn't solve captchas.

## Before you start

- **Run it at home**, on a PC, NAS or mini server. On a rented server, stores are more likely to show security checks or refuse you.
- **Whoever opens the page controls your store accounts.** It's reachable from the same computer only. Leave it that way.
- **The logins are saved unencrypted** in the Docker volume `fgc-server-prototype_profile`. Anyone who can use Docker on the machine, or read its backups, can copy them.
- Allow about 2 GB of memory (the limit set in `compose.yaml`).

## Start

You need Docker with Compose, and Node 22. In the repo's main folder:

```sh
npm ci && npm run build
cd tools/prototypes/server
```

1. **System-call filter.** Save Docker's default profile, [default.json](https://github.com/moby/profiles/blob/main/seccomp/default.json) (Apache-2.0), in this folder as `docker-default-seccomp.json`. Then run:

   ```sh
   node make-seccomp.mjs docker-default-seccomp.json
   ```

   Docker's default filter blocks Chromium's sandbox. This adds the four calls it needs, and keeps the rest of the filter.
2. **Password.** Create a file named `.env` here, with 8 random characters of your own (letters and digits) after the `=`. VNC ignores anything after the eighth. `TZ` sets the clock for daily checks.

   ```
   VNC_PASSWORD=
   TZ=Europe/Berlin
   ```
3. **Start it:** `docker compose up -d --build`
4. **Open** http://localhost:6080/vnc.html and enter the password.
5. In that browser, log in to your stores. Then open the extension from the puzzle-piece menu, pick your stores and click **Check now**.

**From another device**, make an SSH tunnel and open the same address there: `ssh -L 6080:127.0.0.1:6080 you@server`

## When it needs you

The extension's notifications appear inside that browser only. Nothing reaches your phone, so look in now and then. A security check waits 10 minutes.

## Update

- **The extension:** build the new version (`npm run build`), then `docker compose restart`. Your settings, history and logins stay.
- **Chromium:** it does not update itself. At least once a month: `docker compose build --pull --no-cache && docker compose up -d`

## Stop or remove

- `docker compose down` stops it and keeps your logins.
- `docker compose down --volumes` also **deletes the logins, settings, claim history and saved codes**. This can't be undone.

## If it doesn't start

`docker compose logs` shows why.

- **"No usable sandbox"**: the host blocks user namespaces. Ubuntu 23.10 and later restrict them, and some NAS systems may too. Don't add `--no-sandbox`: a hostile web page could then get much closer to your logins. Use another host.
- **Permission denied on `/extension`**: the container runs as user 1000, which must be able to read `dist/chrome`.
