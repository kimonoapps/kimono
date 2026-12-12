#!/usr/bin/env sh
# Validates the mesh isolation policy with the pinned Headscale image. Since
# 0.29 an offline check needs a config and a throwaway database.
set -eu
here="$(cd "$(dirname "$0")/.." && pwd)"
tag="$(sed -n 's/^HEADSCALE_TAG=//p' "$here/.env.example")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/config.yaml" <<'YAML'
server_url: http://headscale.invalid:8080
noise:
  private_key_path: /tmp/noise.key
prefixes:
  v4: 100.64.0.0/10
  v6: fd7a:115c:a1e0::/48
database:
  type: sqlite
  sqlite:
    path: /tmp/db.sqlite
dns:
  magic_dns: false
  override_local_dns: false
policy:
  mode: file
  path: /etc/headscale/policy.hujson
YAML
docker run --rm \
  -v "$tmp/config.yaml:/etc/headscale/config.yaml:ro" \
  -v "$here/headscale/policy.hujson:/etc/headscale/policy.hujson:ro" \
  "docker.io/headscale/headscale:$tag" \
  policy check --force --bypass-grpc-and-access-database-directly --file /etc/headscale/policy.hujson

# The real config, rendered with placeholder values, must load in the pinned
# release: removed keys stop Headscale from starting at all.
mkdir -p "$tmp/data"
sed -e 's|__MESH_DOMAIN__|mesh.example.com|g' \
  -e 's|__MAGIC_DNS_DOMAIN__|kimono.internal|g' \
  -e 's|__OIDC_ISSUER__|https://accounts.example.com/application/o/kimono-headscale/|g' \
  -e 's|__OIDC_CLIENT_ID__|kimono-headscale|g' \
  -e 's|__NODE_EXPIRY__|180d|g' \
  -e 's|only_start_if_oidc_is_available: true|only_start_if_oidc_is_available: false|' \
  "$here/headscale/config.yaml.tmpl" > "$tmp/real.yaml"
docker run --rm -e HEADSCALE_OIDC_CLIENT_SECRET=placeholder \
  -v "$tmp/real.yaml:/etc/headscale/config.yaml:ro" \
  -v "$here/headscale/policy.hujson:/etc/headscale/policy.hujson:ro" \
  -v "$tmp/data:/var/lib/headscale" --tmpfs /var/run/headscale \
  "docker.io/headscale/headscale:$tag" configtest
echo "Config is valid"
