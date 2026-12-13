#!/usr/bin/env bash
# Fetches Discord's Social SDK (the Discord sign-in for your status) into
# apps/compose/vendor/discord-social-sdk, from the private
# kimonoapps/discord-social-sdk repo: Discord's SDK isn't ours to publish here.
# Builds without it still work; they just have no Discord sign-in.
#
#   apps/compose/scripts/discord-sdk.sh
#
# Uses DISCORD_SDK_TOKEN (CI: a token that can read that repo), else gh's own sign-in.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)/vendor/discord-social-sdk"
if [ -n "${CI:-}" ]; then TOKEN="${DISCORD_SDK_TOKEN:-}"
else TOKEN="${DISCORD_SDK_TOKEN:-$(gh auth token -u akramboussanni 2>/dev/null || gh auth token 2>/dev/null || true)}"; fi
[ -n "$TOKEN" ] || { echo "No token for kimonoapps/discord-social-sdk; building without the Discord sign-in." >&2; exit 0; }
URL="https://x-access-token:$TOKEN@github.com/kimonoapps/discord-social-sdk.git"

if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull -q --ff-only "$URL" main || echo "Couldn't update the Discord Social SDK; keeping the one there." >&2
else
  rm -rf "$DIR"
  if ! git clone -q --depth 1 "$URL" "$DIR"; then
    rm -rf "$DIR"
    echo "Couldn't fetch kimonoapps/discord-social-sdk; building without the Discord sign-in." >&2
    exit 0
  fi
  git -C "$DIR" remote set-url origin https://github.com/kimonoapps/discord-social-sdk.git
fi
echo "Discord Social SDK $(cat "$DIR/VERSION") in $DIR."
# For xcodegen (iosApp/project.yml includes discord.yml when this is true).
[ -n "${GITHUB_ENV:-}" ] && echo "KIMONO_DISCORD_SDK=true" >> "$GITHUB_ENV"
exit 0
