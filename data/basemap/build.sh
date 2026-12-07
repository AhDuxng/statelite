#!/usr/bin/env bash
# Builds the self-hosted basemap (docs/08-frontend.md §6) into OUT (default data/basemap/out):
#   vietnam.pmtiles                     OpenStreetMap vector tiles (Protomaps build), Vietnam and the East Sea, z0-14
#   fonts/Noto Sans {Regular,Medium,Italic}/*.pbf, sprites/v4/light*   glyphs and icons the style needs
# Downloads happen here, at build time; the browser only ever fetches these files from our own server.
# Needs the pmtiles CLI (go install github.com/protomaps/go-pmtiles@latest), or set PMTILES to its path.
set -euo pipefail
OUT="${1:-$(cd "$(dirname "$0")" && pwd)/out}"
PMTILES="${PMTILES:-$(command -v pmtiles || command -v go-pmtiles || true)}"
BBOX="${BBOX:-101.5,6.0,117.8,23.6}"
MAXZOOM="${MAXZOOM:-14}"
test -n "$PMTILES" || { echo "pmtiles CLI not found; set PMTILES" >&2; exit 1; }
mkdir -p "$OUT"

build="${PROTOMAPS_BUILD:-$(curl -fsS https://build-metadata.protomaps.dev/builds.json | python3 -c 'import json,sys; print(json.load(sys.stdin)[-1]["key"])')}"
echo "extracting $build bbox=$BBOX maxzoom=$MAXZOOM"
"$PMTILES" extract "https://build.protomaps.com/$build" "$OUT/vietnam.pmtiles.tmp" --bbox="$BBOX" --maxzoom="$MAXZOOM"
mv "$OUT/vietnam.pmtiles.tmp" "$OUT/vietnam.pmtiles"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
curl -fsSL https://codeload.github.com/protomaps/basemaps-assets/tar.gz/refs/heads/main | tar -xz -C "$tmp"
src="$tmp/basemaps-assets-main"
rm -rf "$OUT/fonts" "$OUT/sprites"
mkdir -p "$OUT/fonts" "$OUT/sprites/v4"
for font in "Noto Sans Regular" "Noto Sans Medium" "Noto Sans Italic"; do cp -R "$src/fonts/$font" "$OUT/fonts/"; done
cp "$src"/sprites/v4/light.json "$src"/sprites/v4/light.png "$src"/sprites/v4/light@2x.json "$src"/sprites/v4/light@2x.png "$OUT/sprites/v4/"
echo "$build" > "$OUT/BUILD"
du -sh "$OUT"
