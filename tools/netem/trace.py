"""Builds and replays a Starlink link trace for the netem harness (docs/12-testing.md §3.3).

python3 -I trace.py build --history h1.json [--history h2.json ...] --dl-dump s1.json [...] --ul-dump s2.json [...] --out trace.json
python3 -I trace.py play --trace trace.json --start 0 --queue-ms 60 --log play.jsonl      (inside the router namespace, as root)
python3 -I trace.py align --dump session.json --log play.jsonl --omit-s 3 --lead-s 1
python3 -I trace.py capacity --log play.jsonl --start WALL --end WALL
python3 -I trace.py scenario --trace trace.json     (the run.sh scenario line: first sample, used to create the qdiscs)

build: RTT and loss per second come from the dish's own 1 Hz history (popPingLatencyMs, popPingDropRate) over the
seconds where the dish carried under 5 Mbit/s, plus the PoP -> node leg measured by the sessions; link rate per second
comes from the server-side steady throughput of saturating sessions (`stlctl spool dump`), divided by the TCP payload
share of an Ethernet frame. Histories are dish_history.py --out files.
play: applies one sample per step with `tc qdisc change` on the netem (delay, loss) and tbf (rate) qdiscs run.sh
created, and logs the wall time of each step so report.py can find the capacity inside any measurement window.
"""
import argparse
import datetime
import json
import math
import re
import signal
import statistics
import subprocess
import sys
import time

traceFormat = 'statelite-trace/1'
tcpPayloadShare = 1448 / 1514
idleMbitMax = 5


def wallSeconds(text):
    text = re.sub(r'(\.\d{6})\d+', r'\1', text.replace('Z', '+00:00'))
    return datetime.datetime.fromisoformat(text).timestamp()


def historySeconds(history):
    size = len(history['popPingLatencyMs'])
    current = history['current']
    rows = {}
    for counter in range(current - size, current):
        i = counter % size
        second = round(history['fetchedAt'] - (current - 1 - counter))
        rows[second] = {
            'rttMs': history['popPingLatencyMs'][i],
            'drop': history['popPingDropRate'][i],
            'busyMbit': (history['downlinkThroughputBps'][i] + history['uplinkThroughputBps'][i]) / 1e6,
        }
    return rows


def idleRuns(seconds, minLength):
    runs, run, last = [], [], None
    for second in sorted(seconds):
        row = seconds[second]
        idle = row['busyMbit'] <= idleMbitMax and not math.isnan(row['rttMs'])
        if idle and last is not None and second == last + 1:
            run.append(row)
        else:
            if len(run) >= minLength:
                runs.append(run)
            run = [row] if idle else []
        last = second
    if len(run) >= minLength:
        runs.append(run)
    return runs


def phaseWindow(dump, phase):
    series = dump['result']['Series']
    times = [t for t, p in zip(series['tMs'], series['phase']) if p == phase]
    if not times:
        return None
    skip = 0 if phase == 'idle' else dump['header']['prm']['steadySkipMs']
    return min(times) + skip, max(times)


def perSecond(dump, phase, key):
    window = phaseWindow(dump, phase)
    if not window:
        return []
    series = dump['result']['Series']
    buckets = {}
    for t, value, p in zip(series['tMs'], series[key], series['phase']):
        if p == phase and value is not None and window[0] <= t <= window[1]:
            buckets.setdefault((t - window[0]) // 1000, []).append(value)
    return [statistics.fmean(buckets[k]) / tcpPayloadShare for k in sorted(buckets)]


def legRtt(dump, seconds):
    window = phaseWindow(dump, 'idle')
    if not window or dump['result']['RttIdleP50'] is None:
        return None
    t0 = wallSeconds(dump['header']['t0Wall'])
    pop = [seconds[s]['rttMs'] for s in range(math.floor(t0 + window[0] / 1000), math.ceil(t0 + window[1] / 1000) + 1)
           if s in seconds and not math.isnan(seconds[s]['rttMs'])]
    if not pop:
        return None
    return dump['result']['RttIdleP50'] - statistics.median(pop)


def oneWayLossPct(roundTripDrop):
    return 100 * (1 - math.sqrt(max(0.0, 1 - min(1.0, roundTripDrop))))


def build(args):
    seconds = {}
    for path in args.history:
        seconds.update(historySeconds(json.load(open(path))))
    dlDumps = [json.load(open(p)) for p in args.dl_dump]
    ulDumps = [json.load(open(p)) for p in args.ul_dump]
    legs = [leg for leg in (legRtt(d, seconds) for d in dlDumps + ulDumps) if leg is not None]
    leg = args.leg_rtt_ms if args.leg_rtt_ms is not None else (statistics.median(legs) if legs else None)
    if leg is None:
        sys.exit('no history covers a session idle phase: pass --leg-rtt-ms')
    rows = [row for run in idleRuns(seconds, args.min_run_s) for row in run]
    dl = [v for d in dlDumps for v in perSecond(d, 'download', 'dlMbps')]
    ul = [v for d in ulDumps for v in perSecond(d, 'upload', 'ulMbps')]
    if not rows or not dl or not ul:
        sys.exit('need idle history seconds and saturating sessions for both directions')
    trace = {
        'format': traceFormat,
        'stepMs': 1000,
        'source': {
            'historySeconds': len(rows),
            'historyFrom': datetime.datetime.fromtimestamp(min(seconds), datetime.timezone.utc).isoformat(),
            'historyTo': datetime.datetime.fromtimestamp(max(seconds), datetime.timezone.utc).isoformat(),
            'legRttMs': round(leg, 2),
            'legRttFromSessions': len(legs),
            'dlSessions': len(dlDumps),
            'ulSessions': len(ulDumps),
            'note': args.note or '',
        },
        'rttMs': [round(r['rttMs'] + leg, 2) for r in rows],
        'lossPct': [round(oneWayLossPct(r['drop']), 3) for r in rows],
        'dlMbit': [round(dl[i % len(dl)], 1) for i in range(len(rows))],
        'ulMbit': [round(ul[i % len(ul)], 1) for i in range(len(rows))],
    }
    with open(args.out, 'w') as f:
        json.dump(trace, f)
    print(json.dumps(summary(trace), indent=2))


def summary(trace):
    out = {'seconds': len(trace['rttMs']), **trace['source']}
    for key in ('rttMs', 'lossPct', 'dlMbit', 'ulMbit'):
        values = sorted(trace[key])
        out[key] = {'p5': values[len(values) // 20], 'median': statistics.median(values), 'p95': values[len(values) * 19 // 20], 'max': values[-1]}
    return out


def load(path):
    trace = json.load(open(path))
    if trace.get('format') != traceFormat:
        sys.exit(f'{path}: not a {traceFormat} file')
    return trace


def sample(trace, index):
    i = index % len(trace['rttMs'])
    return {key: trace[key][i] for key in ('rttMs', 'lossPct', 'dlMbit', 'ulMbit')}


def tbfArgs(rateMbit, queueMs):
    burst = max(15140, int(rateMbit * 1e6 / 8 / 250))
    limit = max(2 * burst, int(rateMbit * 1e6 / 8 * queueMs / 1000))
    return f'tbf rate {rateMbit}mbit burst {burst} limit {limit}'


def commands(s, args):
    delay = s['rttMs'] / 2
    return '\n'.join([
        f"qdisc change dev {args.dl_dev} root handle 1: netem delay {delay:.2f}ms loss {s['lossPct']}% limit 100000",
        f"qdisc change dev {args.dl_dev} parent 1: handle 2: {tbfArgs(s['dlMbit'], args.queue_ms)}",
        f"qdisc change dev {args.ul_dev} root handle 1: netem delay {delay:.2f}ms loss {s['lossPct']}% limit 100000",
        f"qdisc change dev {args.ul_dev} parent 1: handle 2: {tbfArgs(s['ulMbit'], args.queue_ms)}",
    ]) + '\n'


def play(args):
    trace = load(args.trace)
    step = trace['stepMs'] / 1000
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    log = open(args.log, 'a', buffering=1) if args.log else None
    start = time.monotonic()
    index = args.start
    while args.steps is None or index < args.start + args.steps:
        delay = start + (index - args.start) * step - time.monotonic()
        if delay > 0:
            time.sleep(delay)
        s = sample(trace, index)
        if args.dry_run:
            sys.stdout.write(commands(s, args))
        else:
            subprocess.run(['tc', '-batch', '-'], input=commands(s, args), text=True, check=True)
        if log:
            log.write(json.dumps({'wall': time.time(), 'index': index, **s}) + '\n')
        index += 1


def readLog(path):
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


def align(args):
    dump = json.load(open(args.dump))
    rows = readLog(args.log)
    t0 = wallSeconds(dump['header']['t0Wall'])
    out = []
    for phase in ('download', 'upload'):
        window = phaseWindow(dump, phase)
        wall = t0 + window[0] / 1000
        before = [r for r in rows if r['wall'] <= wall] or rows[:1]
        out.append(before[-1]['index'] - args.omit_s - args.lead_s)
    print(*out)


def capacity(rows, start, end, key):
    inside = [r for r in rows if start <= r['wall'] < end]
    before = [r for r in rows if r['wall'] < start]
    if before:
        inside = before[-1:] + inside
    return statistics.fmean(r[key] for r in inside) if inside else None


def capacityCommand(args):
    rows = readLog(args.log)
    print(json.dumps({'dlMbit': capacity(rows, args.start, args.end, 'dlMbit'), 'ulMbit': capacity(rows, args.start, args.end, 'ulMbit')}))


def scenario(args):
    trace = load(args.trace)
    first = sample(trace, 0)
    name = args.trace.rsplit('/', 1)[-1].removesuffix('.json')
    print(name, round(first['dlMbit']), round(first['ulMbit']), first['rttMs'] / 2, first['lossPct'], args.queue_ms, '-', args.trace)


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='command', required=True)
    b = sub.add_parser('build')
    b.add_argument('--history', action='append', required=True)
    b.add_argument('--dl-dump', action='append', required=True)
    b.add_argument('--ul-dump', action='append', required=True)
    b.add_argument('--leg-rtt-ms', type=float)
    b.add_argument('--min-run-s', type=int, default=60)
    b.add_argument('--note')
    b.add_argument('--out', required=True)
    p = sub.add_parser('play')
    p.add_argument('--trace', required=True)
    p.add_argument('--start', type=int, default=0)
    p.add_argument('--steps', type=int)
    p.add_argument('--queue-ms', type=int, default=60)
    p.add_argument('--dl-dev', default='r0')
    p.add_argument('--ul-dev', default='r1')
    p.add_argument('--log')
    p.add_argument('--dry-run', action='store_true')
    a = sub.add_parser('align')
    a.add_argument('--dump', required=True)
    a.add_argument('--log', required=True)
    a.add_argument('--omit-s', type=int, default=3)
    a.add_argument('--lead-s', type=int, default=1)
    c = sub.add_parser('capacity')
    c.add_argument('--log', required=True)
    c.add_argument('--start', type=float, required=True)
    c.add_argument('--end', type=float, required=True)
    n = sub.add_parser('scenario')
    n.add_argument('--trace', required=True)
    n.add_argument('--queue-ms', type=int, default=60)
    s = sub.add_parser('summary')
    s.add_argument('--trace', required=True)
    args = parser.parse_args()
    if args.command == 'build':
        build(args)
    elif args.command == 'play':
        play(args)
    elif args.command == 'align':
        align(args)
    elif args.command == 'capacity':
        capacityCommand(args)
    elif args.command == 'scenario':
        scenario(args)
    else:
        print(json.dumps(summary(load(args.trace)), indent=2))


if __name__ == '__main__':
    main()
