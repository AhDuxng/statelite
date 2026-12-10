#!/usr/bin/env bash
# Accuracy harness (docs/12-testing.md §3). Run as root on Linux from the directory build.sh produced:
#   sudo ./run.sh [--repeats 5] [--scenarios "rate10 rate50"] [--clients "browser go"] [--sweep] [--out DIR]
#                 [--scenario "name dlMbit ulMbit oneWayDelayMs lossPct queueMs streams"]...  (replaces the defaults)
#                 [--trace traces/starlink-vn-20261207.json]... [--trace-queue-ms 60] [--trace-stride 60]
# --trace adds a scenario that replays a recorded Starlink link (trace.py) instead of fixed shaping; its name is the file
# name without .json. Repeat r starts at trace second (r-1)*stride. Each client gets its own iperf3 runs, started so that
# their steady window covers the same trace seconds as the session's (docs/12-testing.md §3.3).
# Three network namespaces: client (Chromium, stlctl, iperf3 -c, ping) -> router (netem delay/loss, tbf rate/queue) -> server (stl-node, iperf3 -s).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repeats=5
clients="browser go"
selected=""
sweep=0
custom=()
traces=()
traceQueueMs=60
traceStride=60
out="$here/out"
while [ $# -gt 0 ]; do
  case "$1" in
    --repeats) repeats="$2"; shift 2 ;;
    --scenarios) selected="$2"; shift 2 ;;
    --clients) clients="$2"; shift 2 ;;
    --sweep) sweep=1; shift ;;
    --scenario) custom+=("$2"); shift 2 ;;
    --trace) traces+=("$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"); shift 2 ;;
    --trace-queue-ms) traceQueueMs="$2"; shift 2 ;;
    --trace-stride) traceStride="$2"; shift 2 ;;
    --out) out="$2"; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }
chromium="${CHROMIUM:-$(command -v chromium || command -v chromium-browser || command -v google-chrome || true)}"
for tool in ip tc iperf3 ping python3; do command -v "$tool" >/dev/null || { echo "missing $tool" >&2; exit 1; }; done
case " $clients " in *" browser "*) [ -n "$chromium" ] || { echo "missing chromium (set CHROMIUM)" >&2; exit 1; } ;; esac

# name dlMbit ulMbit oneWayDelayMs lossPct queueMs streams
scenarios=(
  "rate10 10 10 20 0 50 -"
  "rate50 50 50 20 0 50 -"
  "rate200 200 200 20 0 50 -"
  "bloat 50 50 20 0 100 -"
  "starlink 250 30 30 0.5 60 -"
)
[ ${#custom[@]} -eq 0 ] || scenarios=("${custom[@]}")
if [ "$sweep" = 1 ]; then
  for n in 4 6 8 12; do scenarios+=("sweep$n 200 200 15 0.5 50 $n"); done
fi
for trace in "${traces[@]}"; do
  scenarios+=("$(python3 -I "$here/trace.py" scenario --trace "$trace" --queue-ms "$traceQueueMs")")
done

work="$(mktemp -d /tmp/stl-netem.XXXXXX)"
chmod 755 "$work"
pids=()
cleanup() {
  set +e
  pkill -f "$work/chrome" 2>/dev/null
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null; done
  for ns in stl-c stl-r stl-s; do ip netns pids "$ns" 2>/dev/null | xargs -r kill 2>/dev/null; ip netns del "$ns" 2>/dev/null; done
  rm -rf "$work"
}
trap cleanup EXIT

c() { ip netns exec stl-c "$@"; }
r() { ip netns exec stl-r "$@"; }
s() { ip netns exec stl-s "$@"; }

for ns in stl-c stl-r stl-s; do ip netns del "$ns" 2>/dev/null || true; ip netns add "$ns"; ip -n "$ns" link set lo up; done
ip link add c0 netns stl-c type veth peer name r0 netns stl-r
ip link add s0 netns stl-s type veth peer name r1 netns stl-r
ip -n stl-c addr add 10.77.1.2/24 dev c0
ip -n stl-r addr add 10.77.1.1/24 dev r0
ip -n stl-r addr add 10.77.2.1/24 dev r1
ip -n stl-s addr add 10.77.2.2/24 dev s0
for pair in "stl-c c0" "stl-r r0" "stl-r r1" "stl-s s0"; do set -- $pair; ip -n "$1" link set "$2" up; done
ip -n stl-c route add default via 10.77.1.1
ip -n stl-s route add default via 10.77.2.1
r sysctl -qw net.ipv4.ip_forward=1
if command -v ethtool >/dev/null; then
  for pair in "stl-c c0" "stl-r r0" "stl-r r1" "stl-s s0"; do set -- $pair; ip netns exec "$1" ethtool -K "$2" gro off gso off tso off >/dev/null 2>&1 || true; done
fi

eval "$("$here/stlctl" keys gen)"
export SESSION_SIGNING_KEY
mkdir -p "$work/spool" "$work/media" "$out"
s env NODE_ID=netem NODE_PUBLIC_HOST=10.77.2.2 APP_ORIGIN=http://127.0.0.1:8090 CENTRAL_URL=http://127.0.0.1:9 \
  NODE_API_KEY=harness SESSION_VERIFY_KEY="$SESSION_VERIFY_KEY" NODE_LISTEN=10.77.2.2:8443 NODE_UDP_LISTEN=10.77.2.2:8443 NODE_TLS_MODE=self \
  NODE_CHECK_CLIENT_IP=false NODE_MAX_SESSIONS=1 SPOOL_DIR="$work/spool" MEDIA_DIR="$work/media" \
  METRICS_LISTEN=127.0.0.1:9100 UPLOAD_BACKOFF_MAX=24h "$here/stl-node" >"$out/node.log" 2>&1 &
pids+=($!)
s iperf3 -s -B 10.77.2.2 >/dev/null 2>&1 &
pids+=($!)
echo '{}' >"$work/job.json"
c python3 -I "$here/serve.py" --page "$here/page" --job "$work/job.json" --done "$work/done.json" &
pids+=($!)
sleep 2

shape() {
  local dev="$1" rate="$2" delay="$3" loss="$4" queueMs="$5"
  local burst=$(( rate * 1000000 / 8 / 250 )) limit=$(( rate * 1000000 / 8 * queueMs / 1000 ))
  [ "$burst" -ge 15140 ] || burst=15140
  [ "$limit" -ge $(( 2 * burst )) ] || limit=$(( 2 * burst ))
  r tc qdisc del dev "$dev" root 2>/dev/null || true
  r tc qdisc add dev "$dev" root handle 1: netem delay "${delay}ms" loss "${loss}%" limit 100000
  r tc qdisc add dev "$dev" parent 1: handle 2: tbf rate "${rate}mbit" burst "$burst" limit "$limit"
}

mint() {
  local streams="$1" extra=()
  [ "$streams" = - ] || extra=(--dl-streams "$streams" --ul-streams "$streams")
  "$here/stlctl" token mint --node netem --mode speed --params "$here/measurement-params.yaml" "${extra[@]}" |
    python3 -I -c 'import json,sys; j=json.load(sys.stdin); j.update(wsBase="wss://10.77.2.2:8443", httpBase="https://10.77.2.2:8443"); print(json.dumps(j))'
}

spoolFor() {
  local sid="$1" i
  for i in $(seq 60); do
    local f
    f="$(find "$work/spool" -name "*$sid*.slr" | head -1)"
    [ -n "$f" ] && { echo "$f"; return 0; }
    sleep 0.5
  done
  return 1
}

runBrowser() {
  local dir="$1" streams="$2" job sid
  job="$(mint "$streams")"
  sid="$(python3 -I -c 'import json,sys; print(json.loads(sys.argv[1])["sessionId"])' "$job")"
  echo "$job" >"$work/job.json"
  rm -f "$work/done.json"
  mkdir -p "$work/chrome"
  [ -z "${SUDO_USER:-}" ] || chown "$SUDO_USER" "$work/chrome"
  c ping -D -i 0.05 10.77.2.2 >"$dir/browser-ping.txt" 2>&1 &
  local pingPid=$!
  local flags=(--headless=new --no-first-run --password-store=basic --ignore-certificate-errors --disable-background-networking
    --user-data-dir="$work/chrome" http://127.0.0.1:8090/)
  if [ -n "${SUDO_USER:-}" ]; then
    c runuser -u "$SUDO_USER" -- "$chromium" "${flags[@]}" >"$dir/chromium.log" 2>&1 &
  else
    c "$chromium" --no-sandbox "${flags[@]}" >"$dir/chromium.log" 2>&1 &
  fi
  local i
  for i in $(seq 240); do [ -f "$work/done.json" ] && break; sleep 0.5; done
  kill "$pingPid" 2>/dev/null || true
  pkill -f "$work/chrome" 2>/dev/null || true
  sleep 1
  rm -rf "$work/chrome"
  [ -f "$work/done.json" ] && cp "$work/done.json" "$dir/browser-done.json" || echo "browser: no done message" >&2
  local f
  f="$(spoolFor "$sid")" && "$here/stlctl" spool dump "$f" --records >"$dir/browser.json" || echo "browser: no spool for $sid" >&2
}

runGo() {
  local dir="$1" streams="$2" job sid tok
  job="$(mint "$streams")"
  sid="$(python3 -I -c 'import json,sys; print(json.loads(sys.argv[1])["sessionId"])' "$job")"
  tok="$(python3 -I -c 'import json,sys; print(json.loads(sys.argv[1])["token"])' "$job")"
  c ping -D -i 0.05 10.77.2.2 >"$dir/go-ping.txt" 2>&1 &
  local pingPid=$!
  c "$here/stlctl" run --ws wss://10.77.2.2:8443 --token "$tok" --origin http://127.0.0.1:8090 --insecure >"$dir/go-run.txt" 2>&1 || echo "go client failed" >&2
  kill "$pingPid" 2>/dev/null || true
  local f
  f="$(spoolFor "$sid")" && "$here/stlctl" spool dump "$f" --records >"$dir/go.json" || echo "go: no spool for $sid" >&2
}

player=""
startPlayer() {
  local trace="$1" start="$2" log="$3"
  ip netns exec stl-r python3 -I "$here/trace.py" play --trace "$trace" --start "$start" --queue-ms "$traceQueueMs" --log "$log" &
  player=$!
  pids+=("$player")
  sleep 1
}

stopPlayer() {
  kill "$player" 2>/dev/null || true
  wait "$player" 2>/dev/null || true
}

runTraced() {
  local dir="$1" client="$2" streams="$3" trace="$4" start="$5" iperfStreams="$6" offsets
  startPlayer "$trace" "$start" "$dir/trace-$client.jsonl"
  case "$client" in
    browser) runBrowser "$dir" "$streams" ;;
    go) runGo "$dir" "$streams" ;;
  esac
  stopPlayer
  [ -f "$dir/$client.json" ] || return 0
  offsets="$(python3 -I "$here/trace.py" align --dump "$dir/$client.json" --log "$dir/trace-$client.jsonl" --omit-s 3 --lead-s 1)"
  set -- $offsets
  local ulStart="$2"
  startPlayer "$trace" "$1" "$dir/trace-iperf-dl-$client.jsonl"
  c iperf3 -c 10.77.2.2 -P "$iperfStreams" -t 12 -O 3 -R -C bbr -J >"$dir/iperf-dl-$client.json" || true
  stopPlayer
  startPlayer "$trace" "$ulStart" "$dir/trace-iperf-ul-$client.jsonl"
  c iperf3 -c 10.77.2.2 -P "$iperfStreams" -t 12 -O 3 -J >"$dir/iperf-ul-$client.json" || true
  stopPlayer
}

python3 -I - "$out/scenarios.json" "${scenarios[@]}" <<'EOF'
import json, sys
keys = ['name', 'dlMbit', 'ulMbit', 'delayMs', 'lossPct', 'queueMs', 'streams', 'trace']
rows = [dict(zip(keys, s.split())) for s in sys.argv[2:]]
json.dump(rows, open(sys.argv[1], 'w'), indent=2)
EOF

for line in "${scenarios[@]}"; do
  set -- $line
  name="$1" dl="$2" ul="$3" delay="$4" loss="$5" queueMs="$6" streams="$7" trace="${8:--}"
  if [ -n "$selected" ] && [[ " $selected " != *" $name "* ]]; then continue; fi
  shape r0 "$dl" "$delay" "$loss" "$queueMs"
  shape r1 "$ul" "$delay" "$loss" "$queueMs"
  iperfStreams=8
  [ "$streams" = - ] || iperfStreams="$streams"
  for rep in $(seq "$repeats"); do
    dir="$out/raw/$name/$rep"
    mkdir -p "$dir"
    echo "== $name rep $rep"
    if [ "$trace" != - ]; then
      for client in $clients; do runTraced "$dir" "$client" "$streams" "$trace" $(( (rep - 1) * traceStride )) "$iperfStreams"; done
      continue
    fi
    c iperf3 -c 10.77.2.2 -P "$iperfStreams" -t 12 -O 3 -R -C bbr -J >"$dir/iperf-dl.json" || true
    c iperf3 -c 10.77.2.2 -P "$iperfStreams" -t 12 -O 3 -J >"$dir/iperf-ul.json" || true
    for client in $clients; do
      case "$client" in
        browser) runBrowser "$dir" "$streams" ;;
        go) runGo "$dir" "$streams" ;;
      esac
    done
  done
done

python3 -I "$here/report.py" "$out"
[ -n "${SUDO_USER:-}" ] && chown -R "$SUDO_USER" "$out"
