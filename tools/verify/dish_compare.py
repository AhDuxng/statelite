"""Compares a session's server-side throughput with the Starlink dish's own 1 Hz counters (docs/12-testing.md §6).

python3 -I dish_compare.py --dump session.json --history history.json
session.json is `stlctl spool dump` output for the session; history.json is dish_history.py --out, fetched within
15 minutes after the session. The dish counts every byte it carries (all devices on the dish, IP headers, retransmits),
while Statelite counts TCP payload acknowledged by the browser, so the expected ratio is above 1 even when nothing else
uses the link; the report shows the ratio raw and after removing headers and the session's own retransmissions.
"""
import argparse
import datetime
import json
import re
import statistics

ipv4PacketPerPayload = 1500 / 1448


def wallSeconds(text):
    text = re.sub(r'(\.\d{6})\d+', r'\1', text.replace('Z', '+00:00'))
    return datetime.datetime.fromisoformat(text).timestamp()


def dishSamples(history, key):
    values = history[key]
    size = len(values)
    current = history['current']
    out = []
    for counter in range(current - size, current):
        end = history['fetchedAt'] - (current - 1 - counter)
        out.append((end, values[counter % size] / 1e6))
    return out


def ourSamples(dump, key):
    t0 = wallSeconds(dump['header']['t0Wall'])
    series = dump['result']['Series']
    return [(t0 + t / 1000, value, phase) for t, value, phase in zip(series['tMs'], series[key], series['phase']) if value is not None]


def steadyWindow(dump, phase):
    t0 = wallSeconds(dump['header']['t0Wall'])
    series = dump['result']['Series']
    times = [t for t, p in zip(series['tMs'], series['phase']) if p == phase]
    if not times:
        return None
    return t0 + (min(times) + dump['header']['prm']['steadySkipMs']) / 1000, t0 + max(times) / 1000


def pair(dish, ours, window, offset):
    rows = []
    for end, dishMbps in dish:
        start, stop = end - 1 + offset, end + offset
        if start < window[0] or stop > window[1]:
            continue
        inside = [value for wall, value, _ in ours if start <= wall < stop]
        if inside:
            rows.append((stop, dishMbps, statistics.fmean(inside)))
    return rows


def correlation(rows):
    if len(rows) < 3:
        return float('-inf')
    xs, ys = [r[1] for r in rows], [r[2] for r in rows]
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    sxx, syy = sum((x - mx) ** 2 for x in xs), sum((y - my) ** 2 for y in ys)
    if sxx == 0 or syy == 0:
        return float('-inf')
    return sxy / (sxx * syy) ** 0.5


def compare(dump, history, phase, dishKey, ourKey, efficiencyPct):
    window = steadyWindow(dump, phase)
    if not window:
        return None
    dish, ours = dishSamples(history, dishKey), ourSamples(dump, ourKey)
    offsets = [x / 4 for x in range(-12, 13)]
    offset = max(offsets, key=lambda o: correlation(pair(dish, ours, window, o)))
    rows = pair(dish, ours, window, offset)
    if not rows:
        return None
    dishMean = statistics.fmean(r[1] for r in rows)
    ourMean = statistics.fmean(r[2] for r in rows)
    retransmitFactor = 100 / efficiencyPct if efficiencyPct else 1
    expected = ipv4PacketPerPayload * retransmitFactor
    return {
        'phase': phase,
        'seconds': len(rows),
        'alignOffsetS': offset,
        'correlation': correlation(rows),
        'dishMeanMbps': dishMean,
        'stateliteMeanMbps': ourMean,
        'ratioRaw': dishMean / ourMean,
        'expectedRatioNoCrossTraffic': expected,
        'ratioAdjusted': dishMean / ourMean / expected,
        'perSecond': [{'endWall': round(r[0], 2), 'dishMbps': round(r[1], 1), 'stateliteMbps': round(r[2], 1)} for r in rows],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dump', required=True)
    parser.add_argument('--history', required=True)
    args = parser.parse_args()
    dump = json.load(open(args.dump))
    history = json.load(open(args.history))
    efficiency = dump['result'].get('TCPEfficiencyPctDl')
    report = [
        compare(dump, history, 'download', 'downlinkThroughputBps', 'dlMbps', efficiency),
        compare(dump, history, 'upload', 'uplinkThroughputBps', 'ulMbps', None),
    ]
    print(json.dumps([r for r in report if r], indent=2))


if __name__ == '__main__':
    main()
