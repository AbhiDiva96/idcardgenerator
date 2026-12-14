#!/usr/bin/env bash
# One-time preparation, run on the VPS as the deploy user: ./setup-vps.sh card.theavcreation.in you@example.com
# Safe next to other sites: it installs only what is missing and does not touch their configs.
set -euo pipefail

DOMAIN="${1:?usage: setup-vps.sh <domain> <email> [web-port]}"
EMAIL="${2:?usage: setup-vps.sh <domain> <email> [web-port]}"
WEB_PORT="${3:-3020}"
APP_DIR="$HOME/sms"
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"

missing=()
command -v nginx >/dev/null || missing+=(nginx)
command -v certbot >/dev/null || missing+=(certbot)
dpkg -s python3-certbot-nginx >/dev/null 2>&1 || missing+=(python3-certbot-nginx)
command -v openssl >/dev/null || missing+=(openssl)
if [ ${#missing[@]} -gt 0 ]; then
  $SUDO apt-get update
  $SUDO apt-get install -y "${missing[@]}"
fi
command -v docker >/dev/null || curl -fsSL https://get.docker.com | $SUDO sh

mkdir -p "$APP_DIR"
if [ ! -f "$APP_DIR/.env" ]; then
  if ss -ltnH "sport = :$WEB_PORT" | grep -q .; then
    echo "Port $WEB_PORT is in use. Pass a free port as the third argument." >&2
    exit 1
  fi
  (
    umask 077
    cat > "$APP_DIR/.env" <<ENV
DOMAIN=$DOMAIN
WEB_PORT=$WEB_PORT
POSTGRES_PASSWORD=$(openssl rand -hex 24)
SESSION_SECRET=$(openssl rand -hex 32)
FILE_SIGNING_SECRET=$(openssl rand -hex 32)
ENV
  )
  echo "Created $APP_DIR/.env"
fi

# Added separately so an .env from an earlier run gets it too
if ! grep -q '^MINIO_PASSWORD=' "$APP_DIR/.env"; then
  echo "MINIO_PASSWORD=$(openssl rand -hex 24)" >> "$APP_DIR/.env"
fi

$SUDO certbot certonly --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos --no-eff-email \
  --non-interactive --keep-until-expiring --deploy-hook "systemctl reload nginx"

echo "VPS ready. Push to the main branch to deploy."
