"""Builds out/report.json and out/report.md from the raw files run.sh wrote (docs/12-testing.md §3)."""
import datetime
import json
import pathlib
import re
import statistics
import sys

tcpPayloadShare = 1448 / 1514
throughputTolerance = 0.05
pingLine = re.compile(r'^\[(\d+\.\d+)\].*time=([\d.]+) ms')


def load(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def iperfMbps(path):
    data = load(path)
    try:
        return data['end']['sum_received']['bits_per_second'] / 1e6
    except (TypeError, KeyError):
        return None


def wallSeconds(text):
    text = re.sub(r'(\.\d{6})\d+', r'\1', text.replace('Z', '+00:00'))
    return datetime.datetime.fromisoformat(text).timestamp()


def pings(path):
    rows = []
    if path.exists():
        for line in path.read_text().splitlines():
            match = pingLine.match(line)
            if match:
                rows.append((float(match.group(1)), float(match.group(2))))
    return rows


def steadyWindows(dump):
    series = dump['result']['Series']
    skip = dump['header']['prm']['steadySkipMs']
    windows = {}
    for t, phase in zip(series['tMs'], series['phase']):
        if not phase:
            continue
        start, end = windows.get(phase, (t, t))
        windows[phase] = (min(start, t), max(end, t))
    return {phase: (start + (0 if phase == 'idle' else skip), end) for phase, (start, end) in windows.items()}


def pingStats(dump, rows):
    if not rows:
        return {}
    t0 = wallSeconds(dump['header']['t0Wall'])
    out = {}
    for phase, (start, end) in steadyWindows(dump).items():
        values = [rtt for wall, rtt in rows if start <= (wall - t0) * 1000 <= end]
        if values:
            out[phase] = {'min': min(values), 'mean': statistics.fmean(values), 'n': len(values)}
    return out


def kernelRttDl(dump):
    if 'tcp' not in dump:
        return None
    start, end = steadyWindows(dump).get('download', (None, None))
    if start is None:
        return None
    dlConns = {c['c'] for c in dump['conns'] if c['role'] == 'dl'}
    values = [r['rttUs'] / 1000 for r in dump['tcp'] if r['c'] in dlConns and r['rttUs'] and start <= r['t'] / 1000 <= end]
    return statistics.fmean(values) if values else None


def relError(ours, reference):
    if ours is None or not reference:
        return None
    return ours / reference - 1


def within(ours, reference, absolute, relative):
    if ours is None or reference is None:
        return None
    return abs(ours - reference) <= max(absolute, relative * reference)


def session(dir, client, iperfDl, iperfUl):
    dump = load(dir / f'{client}.json')
    if not dump:
        return None
    result = dump['result']
    ping = pingStats(dump, pings(dir / f'{client}-ping.txt'))
    return {
        'flags': result['Flags'] or [],
        'dlMbps': result['DlMbpsSteady'],
        'ulMbps': result['UlMbpsSteady'],
        'iperfDlMbps': iperfDl,
        'iperfUlMbps': iperfUl,
        'dlError': relError(result['DlMbpsSteady'], iperfDl),
        'ulError': relError(result['UlMbpsSteady'], iperfUl),
        'rttIdleMin': result['RttIdleMin'],
        'pingIdleMin': ping.get('idle', {}).get('min'),
        'rttDlMean': result['RttDlMean'],
        'pingDlMean': ping.get('download', {}).get('mean'),
        'kernelRttDlMean': kernelRttDl(dump),
        'rttUlMean': result['RttUlMean'],
        'pingUlMean': ping.get('upload', {}).get('mean'),
        'jitterMs': result['JitterMs'],
        'tcpEfficiencyPctDl': result['TCPEfficiencyPctDl'],
        'streams': [result['DlStreamsUsed'], result['UlStreamsUsed']],
    }


def median(values):
    values = [v for v in values if v is not None]
    return statistics.median(values) if values else None


def summarize(scenario, runs):
    dlCapacity = float(scenario['dlMbit']) * tcpPayloadShare
    ulCapacity = float(scenario['ulMbit']) * tcpPayloadShare
    summary = {key: median(run[key] for run in runs) for key in runs[0] if key not in ('flags', 'streams')}
    summary['runs'] = len(runs)
    summary['flags'] = sorted({flag for run in runs for flag in run['flags']})
    summary['dlErrorRange'] = [min(r['dlError'] for r in runs if r['dlError'] is not None), max(r['dlError'] for r in runs if r['dlError'] is not None)] if any(r['dlError'] is not None for r in runs) else None
    summary['ulErrorRange'] = [min(r['ulError'] for r in runs if r['ulError'] is not None), max(r['ulError'] for r in runs if r['ulError'] is not None)] if any(r['ulError'] is not None for r in runs) else None
    summary['dlVsCapacity'] = relError(summary['dlMbps'], dlCapacity)
    summary['ulVsCapacity'] = relError(summary['ulMbps'], ulCapacity)
    lossless = float(scenario['lossPct']) == 0
    summary['pass'] = {
        'throughputDl': None if summary['dlError'] is None else abs(summary['dlError']) <= throughputTolerance,
        'throughputUl': None if summary['ulError'] is None else abs(summary['ulError']) <= throughputTolerance,
        'idleRtt': within(summary['rttIdleMin'], summary['pingIdleMin'], 2, 0.05),
        'loadedRttDl': within(summary['rttDlMean'], summary['pingDlMean'], 5, 0.10) if lossless else None,
        'loadedRttUl': within(summary['rttUlMean'], summary['pingUlMean'], 5, 0.10) if lossless else None,
        'noFlags': not summary['flags'],
    }
    return summary


def fmt(value, digits=1, pct=False):
    if value is None:
        return '—'
    return f'{value * 100:+.1f}%' if pct else f'{value:.{digits}f}'


def mark(value):
    return '—' if value is None else ('đạt' if value else 'KHÔNG ĐẠT')


def main():
    out = pathlib.Path(sys.argv[1])
    scenarios = json.loads((out / 'scenarios.json').read_text())
    report = []
    for scenario in scenarios:
        base = out / 'raw' / scenario['name']
        if not base.exists():
            continue
        for client in ('browser', 'go'):
            runs = []
            for dir in sorted(p for p in base.iterdir() if p.is_dir()):
                run = session(dir, client, iperfMbps(dir / 'iperf-dl.json'), iperfMbps(dir / 'iperf-ul.json'))
                if run:
                    runs.append(run)
            if runs:
                report.append({'scenario': scenario, 'client': client, 'summary': summarize(scenario, runs), 'runs': runs})
    (out / 'report.json').write_text(json.dumps(report, indent=2))

    lines = [
        '# Báo cáo harness tc/netem',
        '',
        f'Tạo lúc {datetime.datetime.now().astimezone().isoformat(timespec="seconds")}. Giá trị là trung vị qua các lần lặp; sai số so với iperf3 cùng số luồng, cùng cửa sổ (bỏ 3 s đầu, đo 12 s).',
        'Tiêu chí: throughput lệch iperf3 ≤ 5% (F01b); RTT rỗi lệch ping ≤ max(2 ms, 5%); RTT khi tải lệch ping cùng cửa sổ ≤ max(5 ms, 10%), chỉ xét ở kịch bản không mất gói; không có cờ chất lượng.',
        '',
        '| Kịch bản | Client | Lần | DL đo / iperf3 (Mbit/s) | Sai số DL | UL đo / iperf3 | Sai số UL | DL so với trần TCP | RTT rỗi đo / ping (ms) | RTT tải DL đo / ping | RTT tải DL kernel | RTT tải UL đo / ping | Cờ | Kết luận |',
        '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ]
    for item in report:
        sc, s = item['scenario'], item['summary']
        verdict = all(v for v in s['pass'].values() if v is not None)
        failed = [k for k, v in s['pass'].items() if v is False]
        lines.append(
            f"| {sc['name']} ({sc['dlMbit']}/{sc['ulMbit']} Mbit, {2 * float(sc['delayMs']):.0f} ms, loss {sc['lossPct']}%) | {item['client']} | {s['runs']} "
            f"| {fmt(s['dlMbps'])} / {fmt(s['iperfDlMbps'])} | {fmt(s['dlError'], pct=True)} "
            f"| {fmt(s['ulMbps'])} / {fmt(s['iperfUlMbps'])} | {fmt(s['ulError'], pct=True)} | {fmt(s['dlVsCapacity'], pct=True)} "
            f"| {fmt(s['rttIdleMin'])} / {fmt(s['pingIdleMin'])} | {fmt(s['rttDlMean'])} / {fmt(s['pingDlMean'])} | {fmt(s['kernelRttDlMean'])} | {fmt(s['rttUlMean'])} / {fmt(s['pingUlMean'])} "
            f"| {', '.join(s['flags']) or '—'} | {mark(verdict)}{' (' + ', '.join(failed) + ')' if failed else ''} |"
        )
    (out / 'report.md').write_text('\n'.join(lines) + '\n')
    print('\n'.join(lines))


if __name__ == '__main__':
    main()
