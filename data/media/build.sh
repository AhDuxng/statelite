#!/usr/bin/env bash
# Generates the node's sample media (docs/05 §4.4, §4.5) into OUT (default data/media/out):
#   page/manifest.json, page/obj/*   1 HTML ~50 KB, 6 CSS/JS ~400 KB, 18 images ~2 MB (incompressible bytes)
#   hls/master.m3u8, hls/{720p,1080p,2160p}/  HLS VOD 30 s, 2 s segments, ffmpeg testsrc2 (no copyrighted content)
# ffmpeg runs in Docker (FFMPEG_IMAGE) unless a local ffmpeg is found.
set -euo pipefail
OUT="${1:-$(cd "$(dirname "$0")" && pwd)/out}"
FFMPEG_IMAGE="${FFMPEG_IMAGE:-linuxserver/ffmpeg:latest}"
mkdir -p "$OUT/page/obj" "$OUT/hls"

objects=("index.html:51200")
for i in 1 2 3; do objects+=("style$i.css:66560"); done
for i in 1 2 3; do objects+=("app$i.js:70000"); done
for i in $(seq -w 1 18); do objects+=("img$i.jpg:116508"); done

manifest='{"objects":['
total=0
first=1
for entry in "${objects[@]}"; do
  name="${entry%%:*}"; bytes="${entry##*:}"
  head -c "$bytes" /dev/urandom > "$OUT/page/obj/$name"
  total=$((total + bytes))
  [[ $first -eq 1 ]] || manifest+=','
  manifest+="{\"name\":\"$name\",\"bytes\":$bytes}"
  first=0
done
manifest+="],\"count\":${#objects[@]},\"totalBytes\":$total}"
printf '%s\n' "$manifest" > "$OUT/page/manifest.json"
echo "page: ${#objects[@]} objects, $total bytes"

ffmpeg_run() {
  if command -v ffmpeg >/dev/null 2>&1; then
    (cd "$OUT/hls" && ffmpeg "$@")
  else
    docker run --rm -v "$OUT/hls:/work" -w /work "$FFMPEG_IMAGE" "$@"
  fi
}

levels=("720p:1280x720:3000k" "1080p:1920x1080:6000k" "2160p:3840x2160:16000k")
for level in "${levels[@]}"; do
  IFS=: read -r name size rate <<<"$level"
  mkdir -p "$OUT/hls/$name"
  ffmpeg_run -hide_banner -loglevel error -y -f lavfi -i "testsrc2=size=$size:rate=30:duration=30" \
    -c:v libx264 -preset veryfast -profile:v high -pix_fmt yuv420p -g 60 -keyint_min 60 -sc_threshold 0 \
    -b:v "$rate" -minrate "$rate" -maxrate "$rate" -bufsize "$rate" -x264-params nal-hrd=cbr \
    -f hls -hls_time 2 -hls_playlist_type vod -hls_segment_filename "$name/seg%03d.ts" "$name/index.m3u8"
  echo "hls: $name done"
done

cat > "$OUT/hls/master.m3u8" <<'EOF'
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=3300000,RESOLUTION=1280x720,CODECS="avc1.640028"
720p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=6600000,RESOLUTION=1920x1080,CODECS="avc1.640028"
1080p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=17600000,RESOLUTION=3840x2160,CODECS="avc1.640033"
2160p/index.m3u8
EOF
echo "media written to $OUT"
