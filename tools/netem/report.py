"""Builds out/report.json and out/report.md from the raw files run.sh wrote (docs/12-testing.md §3)."""
import datetime
import json
import pathlib
import re
import statistics
import sys

tcpPayloadShare = 1448 / 1514
lossAbsTolerancePct = 0.1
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


def readTraceLog(path):
    if not path.exists():
        return None
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def traceMbit(rows, start, end, key):
    if not rows:
        return None
    inside = [r for r in rows if start <= r['wall'] < end]
    before = [r for r in rows if r['wall'] < start]
    inside = before[-1:] + inside
    return statistics.fmean(r[key] for r in inside) if inside else None


def sessionTraceMbit(dump, rows, phase, key):
    window = steadyWindows(dump).get(phase)
    if not rows or not window:
        return None
    t0 = wallSeconds(dump['header']['t0Wall'])
    return traceMbit(rows, t0 + window[0] / 1000, t0 + window[1] / 1000, key)


def iperfTraceMbit(rows, key):
    if not rows:
        return None
    return traceMbit(rows, rows[0]['wall'] + 1 + 3, rows[0]['wall'] + 1 + 15, key)


def relError(ours, reference):
    if ours is None or not reference:
        return None
    return ours / reference - 1


def within(ours, reference, absolute, relative):
    if ours is None or reference is None:
        return None
    return abs(ours - reference) <= max(absolute, relative * reference)


def session(dir, client):
    dump = load(dir / f'{client}.json')
    if not dump:
        return None
    result = dump['result']
    ping = pingStats(dump, pings(dir / f'{client}-ping.txt'))
    own = (dir / f'iperf-dl-{client}.json').exists()
    iperfDl = iperfMbps(dir / (f'iperf-dl-{client}.json' if own else 'iperf-dl.json'))
    iperfUl = iperfMbps(dir / (f'iperf-ul-{client}.json' if own else 'iperf-ul.json'))
    trace = readTraceLog(dir / f'trace-{client}.jsonl')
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
        'pdvMs': result.get('PdvMs'),
        'lossIdlePct': result.get('LossIdlePct'),
        'lossDownPct': result.get('LossDownPct'),
        'lossUpPct': result.get('LossUpPct'),
        'udpIdleProbes': sum(1 for p in dump.get('udpProbes') or [] if p['phase'] == 'idle'),
        'udpProbes': len(dump.get('udpProbes') or []),
        'tcpEfficiencyPctDl': result['TCPEfficiencyPctDl'],
        'streams': [result['DlStreamsUsed'], result['UlStreamsUsed']],
        'traceDlMbit': sessionTraceMbit(dump, trace, 'download', 'dlMbit'),
        'traceUlMbit': sessionTraceMbit(dump, trace, 'upload', 'ulMbit'),
        'iperfTraceDlMbit': iperfTraceMbit(readTraceLog(dir / f'trace-iperf-dl-{client}.jsonl'), 'dlMbit'),
        'iperfTraceUlMbit': iperfTraceMbit(readTraceLog(dir / f'trace-iperf-ul-{client}.jsonl'), 'ulMbit'),
    }


def median(values):
    values = [v for v in values if v is not None]
    return statistics.median(values) if values else None


def vsCapacity(mbps, linkMbit):
    return relError(mbps, linkMbit * tcpPayloadShare if linkMbit else None)


def summarize(scenario, runs):
    traced = scenario.get('trace', '-') != '-'
    for run in runs:
        dlLink = run['traceDlMbit'] if traced else float(scenario['dlMbit'])
        ulLink = run['traceUlMbit'] if traced else float(scenario['ulMbit'])
        run['dlVsCapacity'] = vsCapacity(run['dlMbps'], dlLink)
        run['ulVsCapacity'] = vsCapacity(run['ulMbps'], ulLink)
        run['iperfDlVsCapacity'] = vsCapacity(run['iperfDlMbps'], run['iperfTraceDlMbit'] if traced else dlLink)
        run['iperfUlVsCapacity'] = vsCapacity(run['iperfUlMbps'], run['iperfTraceUlMbit'] if traced else ulLink)
    summary = {key: median(run[key] for run in runs) for key in runs[0] if key not in ('flags', 'streams')}
    summary['runs'] = len(runs)
    summary['flags'] = sorted({flag for run in runs for flag in run['flags']})
    summary['dlErrorRange'] = [min(r['dlError'] for r in runs if r['dlError'] is not None), max(r['dlError'] for r in runs if r['dlError'] is not None)] if any(r['dlError'] is not None for r in runs) else None
    summary['ulErrorRange'] = [min(r['ulError'] for r in runs if r['ulError'] is not None), max(r['ulError'] for r in runs if r['ulError'] is not None)] if any(r['ulError'] is not None for r in runs) else None
    lossless = float(scenario['lossPct']) == 0
    p = float(scenario['lossPct']) / 100
    summary['pass'] = {
        'throughputDl': None if summary['dlError'] is None else abs(summary['dlError']) <= throughputTolerance,
        'throughputUl': None if summary['ulError'] is None else abs(summary['ulError']) <= throughputTolerance,
        'idleRtt': within(summary['rttIdleMin'], summary['pingIdleMin'], 2, 0.05),
        'loadedRttDl': within(summary['rttDlMean'], summary['pingDlMean'], 5, 0.10) if lossless else None,
        'loadedRttUl': within(summary['rttUlMean'], summary['pingUlMean'], 5, 0.10) if lossless else None,
        'noFlags': not summary['flags'],
        'udpLossIdle': lossWithin(summary['lossIdlePct'], 1 - (1 - p) ** 2, summary['udpIdleProbes']),
        'udpLossDown': lossWithin(summary['lossDownPct'], p, summary['udpProbes']),
        'udpLossUp': lossWithin(summary['lossUpPct'], p, summary['udpProbes']),
    }
    return summary


def lossWithin(measuredPct, expected, n):
    # netem drops each packet independently with probability p on each direction (r0, r1), so the
    # measured share is binomial: accept within three standard errors plus 0.1 percentage point.
    if measuredPct is None or not n:
        return None
    se = (expected * (1 - expected) / n) ** 0.5
    return abs(measuredPct / 100 - expected) <= 3 * se + lossAbsTolerancePct / 100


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
                run = session(dir, client)
                if run:
                    runs.append(run)
            if runs:
                report.append({'scenario': scenario, 'client': client, 'summary': summarize(scenario, runs), 'runs': runs})
    (out / 'report.json').write_text(json.dumps(report, indent=2))

    lines = [
        '# Báo cáo harness tc/netem',
        '',
        f'Tạo lúc {datetime.datetime.now().astimezone().isoformat(timespec="seconds")}. Giá trị là trung vị qua các lần lặp; sai số so với iperf3 cùng số luồng, cùng cửa sổ (bỏ 3 s đầu, đo 12 s). Kịch bản trace: iperf3 chạy riêng cho từng client trên đúng đoạn trace của cửa sổ ổn định; "so với trần" tính theo tốc độ trace áp trong cửa sổ đó (cột trần: phiên / iperf3).',
        'Tiêu chí: throughput lệch iperf3 ≤ 5% (F01b); RTT rỗi lệch ping ≤ max(2 ms, 5%); RTT khi tải lệch ping cùng cửa sổ ≤ max(5 ms, 10%), chỉ xét ở kịch bản không mất gói; mất gói UDP lệch tỷ lệ netem đặt ≤ 3 sai số chuẩn nhị thức + 0,1 điểm % (rảnh: khứ hồi 1 − (1 − p)², chiều xuống và chiều lên: p); không có cờ chất lượng.',
        '',
        '| Kịch bản | Client | Lần | DL đo / iperf3 (Mbit/s) | Sai số DL | UL đo / iperf3 | Sai số UL | DL so với trần TCP (phiên / iperf3) | RTT rỗi đo / ping (ms) | RTT tải DL đo / ping | RTT tải DL kernel | RTT tải UL đo / ping | Mất gói UDP rảnh · xuống · lên (%) | PDV (ms) | Cờ | Kết luận |',
        '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ]
    for item in report:
        sc, s = item['scenario'], item['summary']
        verdict = all(v for v in s['pass'].values() if v is not None)
        failed = [k for k, v in s['pass'].items() if v is False]
        shaping = 'trace' if sc.get('trace', '-') != '-' else f"{sc['dlMbit']}/{sc['ulMbit']} Mbit, {2 * float(sc['delayMs']):.0f} ms, loss {sc['lossPct']}%"
        lines.append(
            f"| {sc['name']} ({shaping}) | {item['client']} | {s['runs']} "
            f"| {fmt(s['dlMbps'])} / {fmt(s['iperfDlMbps'])} | {fmt(s['dlError'], pct=True)} "
            f"| {fmt(s['ulMbps'])} / {fmt(s['iperfUlMbps'])} | {fmt(s['ulError'], pct=True)} | {fmt(s['dlVsCapacity'], pct=True)} / {fmt(s['iperfDlVsCapacity'], pct=True)} "
            f"| {fmt(s['rttIdleMin'])} / {fmt(s['pingIdleMin'])} | {fmt(s['rttDlMean'])} / {fmt(s['pingDlMean'])} | {fmt(s['kernelRttDlMean'])} | {fmt(s['rttUlMean'])} / {fmt(s['pingUlMean'])} "
            f"| {fmt(s['lossIdlePct'], 2)} · {fmt(s['lossDownPct'], 2)} · {fmt(s['lossUpPct'], 2)} | {fmt(s['pdvMs'])} "
            f"| {', '.join(s['flags']) or '—'} | {mark(verdict)}{' (' + ', '.join(failed) + ')' if failed else ''} |"
        )
    (out / 'report.md').write_text('\n'.join(lines) + '\n')
    print('\n'.join(lines))


if __name__ == '__main__':
    main()
