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
