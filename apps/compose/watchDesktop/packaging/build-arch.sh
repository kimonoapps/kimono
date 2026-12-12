#!/usr/bin/env bash
# Builds Kimono Watch for Arch/CachyOS on this machine and makes the package:
#   apps/compose/watchDesktop/packaging/build-arch.sh [version]
# Needs jdk21-openjdk (or any JDK 21) and base-devel; installs with: sudo pacman -U the printed path.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
compose="$(cd "$here/../.." && pwd)"
version="${1:-0.1.0}"
if [ -z "${JAVA_HOME:-}" ]; then
  for j in /usr/lib/jvm/java-21-openjdk /usr/lib/jvm/default; do [ -x "$j/bin/java" ] && export JAVA_HOME="$j" && break; done
fi
(cd "$compose" && ./gradlew --no-configuration-cache -PdesktopOnly :watchDesktop:createDistributable -PkimonoVersion="$version")
work="$(mktemp -d)"
cp "$here/arch/PKGBUILD" "$work/"
(cd "$work" && KIMONO_VERSION="$version" KIMONO_APP_DIR="$compose/watchDesktop/build/compose/binaries/main/app/kimono-watch" KIMONO_PACKAGING_DIR="$here" makepkg -f --nodeps)
pkg="$(ls "$work"/kimono-watch-*.pkg.tar.zst | head -1)"
mkdir -p "$compose/dist" && cp "$pkg" "$compose/dist/"
echo "$compose/dist/$(basename "$pkg")"
