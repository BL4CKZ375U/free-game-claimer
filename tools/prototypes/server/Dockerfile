# PROTOTYPE, not published and not yet run. See README.md.
# Debian's Chromium: a non-Google-branded build (branded Chrome ignores --load-extension
# since version 137), built for amd64 and arm64, with security updates from Debian.
FROM debian:trixie-slim

# Recommended packages are left out on purpose. That includes chromium-sandbox, a setuid
# helper: Chromium uses user namespaces for its sandbox instead (see seccomp in compose.yaml).
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates chromium fonts-noto-color-emoji fonts-noto-core \
    novnc openbox tigervnc-standalone-server tigervnc-tools tzdata websockify \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --uid 1000 --create-home --home-dir /data --shell /usr/sbin/nologin fgc \
  && chmod 700 /data

COPY --chmod=755 start.sh /usr/local/bin/start.sh

USER fgc
ENV HOME=/data DISPLAY=:1
VOLUME /data
EXPOSE 6080
CMD ["/usr/local/bin/start.sh"]
