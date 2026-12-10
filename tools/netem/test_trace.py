"""Tests for trace.py: python3 -I tools/netem/test_trace.py"""
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

here = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location('netemTrace', here / 'trace.py')
trace = importlib.util.module_from_spec(spec)
spec.loader.exec_module(trace)


def history(fetchedAt, latencies, drops, busy):
    size = len(latencies)
    current = 2 * size + 3
    order = [(current - size + i) % size for i in range(size)]
    out = {'fetchedAt': fetchedAt, 'current': current, 'popPingLatencyMs': [0.0] * size, 'popPingDropRate': [0.0] * size,
           'downlinkThroughputBps': [0.0] * size, 'uplinkThroughputBps': [0.0] * size}
    for slot, lat, drop, mbit in zip(order, latencies, drops, busy):
        out['popPingLatencyMs'][slot] = lat
        out['popPingDropRate'][slot] = drop
        out['downlinkThroughputBps'][slot] = mbit * 1e6
    return out


def dump(t0Wall, phases, dl, ul, rttIdleP50=None):
    tMs = [i * 500 for i in range(len(phases))]
    return {'header': {'t0Wall': t0Wall, 'prm': {'steadySkipMs': 1000}},
            'result': {'RttIdleP50': rttIdleP50, 'Series': {'tMs': tMs, 'phase': phases, 'dlMbps': dl, 'ulMbps': ul}}}


class TraceTest(unittest.TestCase):
    def testHistorySecondsOrdersRingBuffer(self):
        rows = trace.historySeconds(history(1000.0, [10, 11, 12, 13], [0, 0, 0.5, 0], [0, 0, 0, 0]))
        self.assertEqual(sorted(rows), [997, 998, 999, 1000])
        self.assertEqual([rows[s]['rttMs'] for s in sorted(rows)], [10, 11, 12, 13])
        self.assertEqual(rows[999]['drop'], 0.5)

    def testIdleRunsSplitOnBusySeconds(self):
        rows = trace.historySeconds(history(1000.0, [10, 11, 12, 13, 14, 15], [0] * 6, [0, 0, 50, 0, 0, 0]))
        runs = trace.idleRuns(rows, 2)
        self.assertEqual([[r['rttMs'] for r in run] for run in runs], [[10, 11], [13, 14, 15]])
        self.assertEqual(len(trace.idleRuns(rows, 3)), 1)

    def testOneWayLossSplitsRoundTripLoss(self):
        self.assertAlmostEqual(trace.oneWayLossPct(0.0), 0.0)
        self.assertAlmostEqual(trace.oneWayLossPct(1.0), 100.0)
        oneWay = trace.oneWayLossPct(0.19) / 100
        self.assertAlmostEqual(1 - (1 - oneWay) ** 2, 0.19)

    def testPerSecondUsesSteadyWindowAndLinkRate(self):
        phases = ['idle'] * 2 + ['download'] * 6
        d = dump('2026-01-01T00:00:00Z', phases, [None, None, 1, 1, 100, 100, 200, 200], [None] * 8)
        rates = trace.perSecond(d, 'download', 'dlMbps')
        self.assertEqual(len(rates), 2)
        self.assertAlmostEqual(rates[0], 100 / trace.tcpPayloadShare)
        self.assertAlmostEqual(rates[1], 200 / trace.tcpPayloadShare)

    def testLegRttSubtractsDishLatencyInIdleWindow(self):
        seconds = {s: {'rttMs': 30.0, 'drop': 0, 'busyMbit': 0} for s in range(1767225590, 1767225610)}
        d = dump('2026-01-01T00:00:00Z', ['idle'] * 4 + ['download'] * 4, [None] * 8, [None] * 8, rttIdleP50=75.0)
        self.assertAlmostEqual(trace.legRtt(d, seconds), 45.0)

    def testAlignStartsIperfSoItsSteadyWindowMatches(self):
        phases = ['idle'] * 4 + [''] * 2 + ['download'] * 30 + [''] * 2 + ['upload'] * 30
        d = dump('2026-01-01T00:00:00Z', phases, [0] * 68, [0] * 68)
        t0 = 1767225600.0
        with tempfile.TemporaryDirectory() as tmp:
            dumpPath, logPath = pathlib.Path(tmp, 'd.json'), pathlib.Path(tmp, 'l.jsonl')
            dumpPath.write_text(json.dumps(d))
            logPath.write_text(''.join(json.dumps({'wall': t0 - 2 + i, 'index': 50 + i}) + '\n' for i in range(60)))
            out = subprocess.run([sys.executable, '-I', str(here / 'trace.py'), 'align', '--dump', str(dumpPath), '--log', str(logPath),
                                  '--omit-s', '3', '--lead-s', '1'], capture_output=True, text=True, check=True).stdout.split()
        self.assertEqual(out, ['52', '68'])

    def testCapacityHoldsLastStepBeforeWindow(self):
        rows = [{'wall': 0, 'dlMbit': 100}, {'wall': 1, 'dlMbit': 200}, {'wall': 2, 'dlMbit': 300}]
        self.assertAlmostEqual(trace.capacity(rows, 0.5, 2.0, 'dlMbit'), 150)


if __name__ == '__main__':
    unittest.main()
