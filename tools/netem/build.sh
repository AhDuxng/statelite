#!/usr/bin/env bash
# Builds everything run.sh needs into tools/netem/dist: stl-node and stlctl for linux/GOARCH (default: host arch),
# the engine worker bundle with the harness page, and the measurement params. Copy dist/ to the Linux test host.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
dist="$root/tools/netem/dist"
arch="${GOARCH:-$(cd "$root/server" && go env GOARCH)}"
rm -rf "$dist"
mkdir -p "$dist/page"
(cd "$root/server" && CGO_ENABLED=0 GOOS=linux GOARCH="$arch" go build -trimpath -o "$dist/stl-node" ./cmd/node)
(cd "$root/server" && CGO_ENABLED=0 GOOS=linux GOARCH="$arch" go build -trimpath -o "$dist/stlctl" ./cmd/stlctl)
pnpm --dir "$root/packages/engine" bundle >/dev/null
cp "$root/packages/engine/dist/worker.js" "$root/packages/engine/dist/udpEcho.js" "$root/tools/netem/page/index.html" "$root/tools/netem/page/driver.js" "$dist/page/"
cp "$root/config/measurement-params.yaml" "$root/tools/netem/run.sh" "$root/tools/netem/serve.py" "$root/tools/netem/report.py" "$root/tools/netem/trace.py" "$dist/"
cp -R "$root/tools/netem/traces" "$dist/"
echo "built $dist (linux/$arch)"
