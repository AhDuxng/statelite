#!/usr/bin/env bash
# Idempotent host setup for the single-host layout. Run as root from deploy/single-host with .env and node.env filled in.
#   sudo ./install.sh          directories, sysctl, nginx vhost (bootstrap or TLS), compose up
set -euo pipefail
cd "$(dirname "$0")"
[[ -f .env && -f node.env ]] || { echo "create .env and node.env from the *.example files first" >&2; exit 1; }
chmod 600 .env node.env
set -a; source .env; set +a

install -d -o 10001 -g 10001 -m 755 "$PUBLIC_DATA_HOST_DIR"
install -d -m 755 "$BASEMAP_HOST_DIR"
install -d -m 755 /var/lib/stl-node/spool /var/lib/stl-node/media

echo tcp_bbr > /etc/modules-load.d/statelite-bbr.conf
modprobe tcp_bbr
cp ../node/sysctl.conf /etc/sysctl.d/90-statelite.conf
sysctl -q --system

render() { APP_DOMAIN="$APP_DOMAIN" PUBLIC_DATA_HOST_DIR="$PUBLIC_DATA_HOST_DIR" BASEMAP_HOST_DIR="$BASEMAP_HOST_DIR" envsubst '${APP_DOMAIN} ${PUBLIC_DATA_HOST_DIR} ${BASEMAP_HOST_DIR}' < "$1"; }
if [[ -f "/etc/letsencrypt/live/$APP_DOMAIN/fullchain.pem" ]]; then
  render nginx/statelite.conf.template > /etc/nginx/sites-available/statelite
else
  render nginx/statelite-bootstrap.conf.template > /etc/nginx/sites-available/statelite
  echo "no certificate yet for $APP_DOMAIN: bootstrap vhost installed; run certbot, then this script again" >&2
fi
ln -sf /etc/nginx/sites-available/statelite /etc/nginx/sites-enabled/statelite
nginx -t
systemctl reload nginx

docker compose up -d --remove-orphans
docker compose ps
