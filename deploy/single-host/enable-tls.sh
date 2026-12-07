#!/usr/bin/env bash
# Run once the A record of APP_DOMAIN points at this host and 8443/tcp is open:
#   sudo ./enable-tls.sh
# Gets the certificate (certbot nginx authenticator, existing account), switches the node to it, installs the TLS vhost.
set -euo pipefail
cd "$(dirname "$0")"
set -a; source .env; set +a
resolved=$(getent ahostsv4 "$APP_DOMAIN" | awk 'NR==1{print $1}')
if [[ -z "$resolved" ]]; then
  echo "$APP_DOMAIN does not resolve yet: add the A record first" >&2
  exit 1
fi
echo "$APP_DOMAIN -> $resolved"
certbot certonly --nginx --non-interactive -d "$APP_DOMAIN"
sed -i 's/^NODE_TLS_MODE=.*/NODE_TLS_MODE=files/' node.env
./install.sh
docker compose up -d --force-recreate node
sleep 3
curl -fsS -o /dev/null -w "node via certificate: %{http_code}\n" "https://$APP_DOMAIN:8443/healthz" || echo "node not reachable on :8443 from this host (check ufw / security group)" >&2
curl -fsS -o /dev/null -w "site: %{http_code}\n" "https://$APP_DOMAIN/vi"
