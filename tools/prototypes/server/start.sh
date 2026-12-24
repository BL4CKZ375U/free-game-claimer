#!/bin/bash
# Starts a virtual screen, a password-protected page to view it, and Chromium with the
# extension. If any of them stops, the container stops and Docker starts it again.
set -euo pipefail

fail() { echo "ERROR: $*" >&2; exit 1; }

[ "$(id -u)" != 0 ] || fail "Don't run this as root: Chromium's sandbox needs a normal user."
[ -f /extension/manifest.json ] || fail "No extension in /extension. Build it first (npm run build)."
# VNC only looks at the first 8 characters, so a longer password would be a false comfort.
[ "${#VNC_PASSWORD}" -eq 8 ] || fail "VNC_PASSWORD must be exactly 8 characters (a limit of VNC)."

umask 077
run=$(mktemp -d)
printf '%s\n' "$VNC_PASSWORD" | tigervncpasswd -f > "$run/vncpasswd"
unset VNC_PASSWORD # the browser doesn't need to know it

# The screen. VNC itself is reachable from inside the container only.
rm -f /tmp/.X1-lock /tmp/.X11-unix/X1
Xtigervnc :1 -geometry 1280x900 -depth 24 -localhost -rfbport 5901 \
  -SecurityTypes VncAuth -PasswordFile "$run/vncpasswd" &
for _ in $(seq 50); do [ -S /tmp/.X11-unix/X1 ] && break; sleep 0.2; done
[ -S /tmp/.X11-unix/X1 ] || fail "The virtual screen did not start."

# A window manager, so windows can be minimized and brought to the front.
openbox &

# The page. Compose publishes it on the host's localhost only.
websockify --web=/usr/share/novnc 0.0.0.0:6080 127.0.0.1:5901 &

# A container that was killed leaves Chromium's profile lock behind. Nothing else uses this profile.
mkdir -p /data/profile
rm -f /data/profile/Singleton*

# Debian's launcher only allows extensions named in CHROMIUM_FLAGS, not on the command line.
# --password-store=basic: there is no keyring here, so logins are saved unencrypted (see README).
# There is deliberately no --no-sandbox: without a working sandbox, Chromium must not start.
export CHROMIUM_FLAGS="--load-extension=/extension"
chromium --user-data-dir=/data/profile --password-store=basic \
  --no-first-run --no-default-browser-check --start-maximized about:blank &
browser=$!

# On "docker stop", close Chromium first and let it save.
stop() { kill -TERM "$browser" 2>/dev/null || true; wait "$browser" || true; exit 0; }
trap stop TERM INT

wait -n || true
echo "A part of the server stopped, so the container stops too." >&2
kill -TERM "$browser" 2>/dev/null || true
wait "$browser" || true
exit 1
