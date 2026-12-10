package compute

import (
	"bytes"
	"encoding/json"
	"math"
	"slices"
	"testing"

	"github.com/statelite/statelite/server/internal/protocol"
)

func u64(v uint64) *uint64 { return &v }
func i64(v int64) *int64   { return &v }

func syntheticSpool(mode string) *protocol.Spool {
	prm := protocol.DefaultParams()
	prm.IdleProbeCount = 5
	prm.DlStreams, prm.UlStreams = 2, 1
	prm.DlDurationMs, prm.UlDurationMs = 4000, 4000
	prm.SteadySkipMs = 1000
	sp := &protocol.Spool{Header: protocol.Header{Type: "header", Sid: "s", Nid: "hn1", CcAlgo: "bbr", Prm: prm, Mode: mode, Net: "test"}}
	sp.Conns = []protocol.ConnRecord{
		{C: 1, Role: "dl", TOpen: 900_000, TClose: 5_000_000},
		{C: 2, Role: "dl", TOpen: 900_000, TClose: 5_000_000},
		{C: 3, Role: "ul", TOpen: 5_900_000, TClose: 10_000_000},
	}
	var acked1, acked2 uint64
	for i := 0; i <= 8; i++ {
		t := int64(1_000_000 + i*500_000)
		if i > 0 {
			if i <= 2 {
				acked1 += 250_000
			} else {
				acked1 += 1_000_000
			}
			acked2 += 500_000
		}
		retrans := uint64(0)
		if i == 8 {
			retrans = 105_000
		}
		sp.TCP = append(sp.TCP,
			protocol.TCPRecord{C: 1, T: t, AppBytes: int64(acked1), BytesAcked: acked1, BytesSent: u64(acked1 + retrans), BytesRetrans: u64(retrans)},
			protocol.TCPRecord{C: 2, T: t, AppBytes: int64(acked2), BytesAcked: acked2, BytesSent: u64(acked2), BytesRetrans: u64(0)},
		)
	}
	var recv uint64
	for i := 0; i <= 8; i++ {
		if i > 0 {
			recv += 125_000
		}
		sp.TCP = append(sp.TCP, protocol.TCPRecord{C: 3, T: int64(6_000_000 + i*500_000), AppBytes: int64(recv), BytesReceived: recv})
	}
	idleRtt := []int64{40, 42, -1, 41, 45}
	for i, rtt := range idleRtt {
		p := protocol.ProbeRecord{Seq: i + 1, Phase: "idle", TSent: int64(i) * 100_000}
		if rtt > 0 {
			p.TRecv = i64(p.TSent + rtt*1000)
		}
		sp.Probes = append(sp.Probes, p)
	}
	dlProbes := []struct{ t, rtt int64 }{{1_500_000, 200}, {2_500_000, 60}, {3_500_000, 80}, {4_500_000, 70}}
	for i, d := range dlProbes {
		sp.Probes = append(sp.Probes, protocol.ProbeRecord{Seq: 6 + i, Phase: "download", TSent: d.t, TRecv: i64(d.t + d.rtt*1000)})
	}
	sp.Phases = []protocol.PhaseRecord{
		{Name: "idle", TStart: 0, TEnd: 500_000, Reason: "duration"},
		{Name: "download", TStart: 1_000_000, TEnd: 5_000_000, Reason: "duration"},
		{Name: "upload", TStart: 6_000_000, TEnd: 10_000_000, Reason: "duration"},
	}
	sp.End = &protocol.EndRecord{Reason: "complete", T: 10_100_000}
	return sp
}

func eq(t *testing.T, name string, got *float64, want float64) {
	t.Helper()
	if got == nil || math.Abs(*got-want) > 1e-9 {
		if got == nil {
			t.Errorf("%s = nil, want %v", name, want)
			return
		}
		t.Errorf("%s = %v, want %v", name, *got, want)
	}
}

func TestComputeHandVectors(t *testing.T) {
	r := Compute(syntheticSpool(protocol.ModeSpeed))
	eq(t, "dlMean", r.DlMbpsMean, 21)
	eq(t, "dlSteady", r.DlMbpsSteady, 24)
	eq(t, "dlP10", r.DlMbpsP10, 24)
	eq(t, "dlP90", r.DlMbpsP90, 24)
	eq(t, "ulMean", r.UlMbpsMean, 2)
	eq(t, "ulSteady", r.UlMbpsSteady, 2)
	eq(t, "tcpEfficiency", r.TCPEfficiencyPctDl, (10_605_000.0-105_000.0)/10_605_000.0*100)
	eq(t, "rttIdleMin", r.RttIdleMin, 40)
	eq(t, "rttIdleP50", r.RttIdleP50, 41.5)
	eq(t, "rttIdleP95", r.RttIdleP95, 44.55)
	if r.PdvMs != nil || r.LossIdlePct != nil || r.LossDownPct != nil {
		t.Errorf("udp metrics without udp probes: pdv %v loss %v", r.PdvMs, r.LossIdlePct)
	}
	eq(t, "jitter", r.JitterMs, 0.3671875)
	eq(t, "rttDlP50", r.RttDlP50, 70)
	eq(t, "rttDlP95", r.RttDlP95, 79)
	eq(t, "rttDlMean", r.RttDlMean, 70)
	eq(t, "bufferDelayDl", r.BufferDelayPctDl, 75)
	eq(t, "loss", r.ProbeLossPct, 100.0/9)
	if r.DataUsedMb != 11.5 {
		t.Errorf("dataUsed %v", r.DataUsedMb)
	}
	if len(r.Flags) != 0 || !r.IsFullTest {
		t.Errorf("flags %v full %v", r.Flags, r.IsFullTest)
	}
	if *r.DlStreamsUsed != 2 || *r.UlStreamsUsed != 1 {
		t.Error("streams used")
	}
	if len(r.Series.TMs) != 21 || r.Series.Phase[4] != "download" {
		t.Errorf("series len %d phase %v", len(r.Series.TMs), r.Series.Phase[4])
	}
}

func TestComputeFlags(t *testing.T) {
	sp := syntheticSpool(protocol.ModeFull)
	sp.Header.Prm.DlStreams = 4
	sp.ClientEvents = []protocol.ClientEventRecord{{Name: "visibility_hidden", T: 2_000_000}, {Name: "visibility_visible", T: 2_500_000}}
	sp.Client = []protocol.ClientRecord{{Kind: "env", Payload: json.RawMessage(`{"phase":"upload","loopDelayP95Ms":80}`)}}
	r := Compute(sp)
	for _, f := range []string{"few_streams", "tab_hidden", "client_cpu_bound", "partial"} {
		if !slices.Contains(r.Flags, f) {
			t.Errorf("missing flag %s in %v", f, r.Flags)
		}
	}
	if r.IsFullTest {
		t.Error("full mode without browse/stream must be partial")
	}
	single := Compute(syntheticSpool(protocol.ModeDownload))
	if !slices.Contains(single.Flags, "single_phase") || single.IsFullTest {
		t.Errorf("single phase flags %v", single.Flags)
	}
}

func TestTunnelSuspectFromMss(t *testing.T) {
	cases := []struct {
		mss  []uint32
		want bool
	}{
		{[]uint32{1448, 1448, 1448}, false},
		{[]uint32{1428, 1428, 1428}, false},
		{[]uint32{1460, 1440, 1460}, false},
		{[]uint32{1368, 1368, 1368}, true},
		{[]uint32{1228, 1448, 1228}, true},
		{[]uint32{1448, 1368, 1448}, false},
		{[]uint32{0, 0, 0}, false},
	}
	for _, c := range cases {
		sp := syntheticSpool(protocol.ModeFull)
		for i := range sp.Conns {
			sp.Conns[i].Mss = c.mss[i]
		}
		if got := slices.Contains(Compute(sp).Flags, "tunnel_suspect"); got != c.want {
			t.Errorf("mss %v: tunnel_suspect %v, want %v", c.mss, got, c.want)
		}
	}
}

func TestSpoolRoundTripAndGrid(t *testing.T) {
	sp := syntheticSpool(protocol.ModeSpeed)
	records := []any{sp.Header}
	for _, c := range sp.Conns {
		c.Type = "conn"
		records = append(records, c)
	}
	for _, s := range sp.TCP {
		s.Type = "tcp"
		records = append(records, s)
	}
	for _, p := range sp.Probes {
		p.Type = "probe"
		records = append(records, p)
	}
	for _, p := range sp.Phases {
		p.Type = "phase"
		records = append(records, p)
	}
	end := *sp.End
	end.Type = "end"
	records = append(records, end)
	var buf bytes.Buffer
	if err := protocol.EncodeSpool(&buf, records); err != nil {
		t.Fatal(err)
	}
	decoded, err := protocol.DecodeSpool(buf.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	a, b := Compute(sp), Compute(decoded)
	if *a.DlMbpsSteady != *b.DlMbpsSteady || *a.JitterMs != *b.JitterMs {
		t.Fatal("round trip changed result")
	}
	rows := Grid(decoded)
	if len(rows) != 101 {
		t.Fatalf("grid rows %d", len(rows))
	}
	sum := 0.0
	n := 0
	for _, row := range rows {
		if row.TUs >= 2_000_000 && row.TUs < 5_000_000 && row.DlMbps != nil {
			sum += *row.DlMbps
			n++
		}
	}
	if n != 30 || math.Abs(sum/float64(n)-24) > 1e-9 {
		t.Fatalf("grid steady mean %v over %d", sum/float64(n), n)
	}
}

func TestSeriesSkipsPhaseEdgeSliver(t *testing.T) {
	w := window{ok: true, start: 0, end: 1_050_000}
	if v := cellThroughput(nil, "dl", w, 1_000_000, 1_500_000, bytesAcked); v != nil {
		t.Errorf("sliver cell = %v, want nil", *v)
	}
}
