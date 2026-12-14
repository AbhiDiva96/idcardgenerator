#!/usr/bin/env bash
# Runs on the VPS from ~/sms. CI sets SERVER_IMAGE and CLIENT_IMAGE.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE="${ENV_FILE:-.env}"
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE. Run setup-vps.sh first." >&2; exit 1; }
compose() { docker compose --env-file "$ENV_FILE" -f docker-compose.prod.yml "$@"; }
setting() { sed -n "s/^$1=//p" "$ENV_FILE"; }

# Back up the database before new migrations run (keeps the last 10).
if [ -n "$(compose ps -q --status running postgres)" ]; then
  mkdir -p backups
  compose exec -T postgres pg_dump -U sms sms_idcards | gzip > "backups/db-$(date +%Y%m%d-%H%M%S).sql.gz"
  ls -1t backups/db-*.sql.gz | tail -n +11 | xargs -r rm --
fi

if ! compose up -d --no-build --remove-orphans --wait --wait-timeout 240; then
  compose ps
  compose logs --tail 60 server web
  exit 1
fi

# Install the host nginx site. A bad config is rolled back so other sites on this VPS keep reloading.
if [ "${SKIP_NGINX:-}" != "1" ]; then
  SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"
  domain="$(setting DOMAIN)"
  port="$(setting WEB_PORT)"
  site=/etc/nginx/sites-available/sms
  link=/etc/nginx/sites-enabled/sms
  previous="$(mktemp)"
  had_previous=0
  if [ -f "$site" ]; then cp "$site" "$previous"; had_previous=1; fi

  sed -e "s/__DOMAIN__/$domain/g" -e "s/__WEB_PORT__/${port:-3020}/g" deploy/nginx.conf | $SUDO tee "$site" >/dev/null
  $SUDO ln -sfn "$site" "$link"
  if ! $SUDO nginx -t; then
    if [ "$had_previous" = 1 ]; then $SUDO cp "$previous" "$site"; else $SUDO rm -f "$link" "$site"; fi
    echo "nginx config rejected; previous state restored." >&2
    exit 1
  fi
  $SUDO systemctl reload nginx
  rm -f "$previous"
fi

docker image prune -f >/dev/null
# Remove this app's older release images so they do not fill the disk (other apps are left alone).
if [ -n "${SERVER_IMAGE:-}" ] && [ -n "${CLIENT_IMAGE:-}" ]; then
  docker images "${SERVER_IMAGE%:*}" --format '{{.Repository}}:{{.Tag}}' |
    { grep -vxF -e "$SERVER_IMAGE" -e "$CLIENT_IMAGE" || true; } | xargs -r docker rmi >/dev/null || true
fi
compose ps
