package compute

import (
	"encoding/json"
	"math"
	"slices"
	"sort"

	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/stats"
)

type Result struct {
	CalcVersion        int
	CcAlgo             string
	IsFullTest         bool
	Flags              []string
	DlMbpsMean         *float64
	DlMbpsSteady       *float64
	DlMbpsP10          *float64
	DlMbpsP90          *float64
	UlMbpsMean         *float64
	UlMbpsSteady       *float64
	UlMbpsP10          *float64
	UlMbpsP90          *float64
	RttIdleMin         *float64
	RttIdleP50         *float64
	RttIdleP95         *float64
	RttDlP50           *float64
	RttDlP95           *float64
	RttDlMean          *float64
	RttUlP50           *float64
	RttUlP95           *float64
	RttUlMean          *float64
	BufferDelayPctDl   *float64
	BufferDelayPctUl   *float64
	JitterMs           *float64
	PdvMs              *float64
	ProbeLossPct       *float64
	LossIdlePct        *float64
	LossDlPct          *float64
	LossUlPct          *float64
	LossDownPct        *float64
	LossUpPct          *float64
	PopRttMs           *float64
	AccessRttMs        *float64
	TCPEfficiencyPctDl *float64
	DlStreamsUsed      *int
	UlStreamsUsed      *int
	BrowseMsMedian     *float64
	StreamStartupMs    *float64
	StreamStalls       *int
	StreamStallMs      *float64
	StreamMaxLevel     *string
	StreamNativeHls    *bool
	DataUsedMb         float64
	Series             Series
}

type Series struct {
	TMs    []float64  `json:"tMs"`
	DlMbps []*float64 `json:"dlMbps"`
	UlMbps []*float64 `json:"ulMbps"`
	RttMs  []*float64 `json:"rttMs"`
	Phase  []string   `json:"phase"`
}

type window struct {
	start, end int64
	ok         bool
}

func (w window) duration() float64 { return float64(w.end-w.start) / 1e6 }

const (
	seriesCellUs     = 500_000
	cpuBoundLoopMs   = 50.0
	receiverLimitPct = 50.0
	// Smallest MSS of a 1500-byte path: IPv6 1500 - 40 (RFC 8200) - 20 (RFC 9293) - 12 timestamps option (RFC 7323).
	// IPv4 gives 1448, or 1460 and 1440 without timestamps. Starlink measured 1448 (IPv4) and 1428 (IPv6).
	tunnelMssMin = 1428
)

func Compute(sp *protocol.Spool) Result {
	prm := sp.Header.Prm
	idx := newIndex(sp)
	r := Result{CalcVersion: protocol.CalcVersion, CcAlgo: sp.Header.CcAlgo}

	phases := phaseWindows(sp)
	skipUs := int64(prm.SteadySkipMs) * 1000
	dl, ul := phases[protocol.PhaseDownload], phases[protocol.PhaseUpload]

	if dl.ok {
		r.DlMbpsMean, r.DlMbpsSteady, r.DlMbpsP10, r.DlMbpsP90 = throughput(idx, "dl", dl, skipUs, bytesAcked)
		r.DlStreamsUsed = ptr(idx.countRole("dl"))
		r.TCPEfficiencyPctDl = tcpEfficiency(idx, dl)
	}
	if ul.ok {
		r.UlMbpsMean, r.UlMbpsSteady, r.UlMbpsP10, r.UlMbpsP90 = throughput(idx, "ul", ul, skipUs, bytesReceived)
		r.UlStreamsUsed = ptr(idx.countRole("ul"))
	}
	probeTimeoutUs := int64(prm.ProbeTimeoutMs) * 1000
	latency(&r, sp.Probes, phases, skipUs, probeTimeoutUs)
	udpMetrics(&r, sp)
	pathMetrics(&r, sp)
	clientMetrics(&r, sp.Client)
	r.DataUsedMb = dataUsedMb(idx, sp.HTTP)
	r.Flags = flags(sp, idx, phases)
	r.IsFullTest = protocol.IsStatsMode(sp.Header.Mode) && !slices.Contains(r.Flags, "partial")
	r.Series = buildSeries(sp, idx, phases, probeTimeoutUs)
	return r
}

func phaseWindows(sp *protocol.Spool) map[string]window {
	out := map[string]window{}
	for _, p := range sp.Phases {
		ok := p.TEnd > p.TStart && (p.Reason == "duration" || p.Reason == "done" || p.Reason == "timeout")
		out[p.Name] = window{start: p.TStart, end: p.TEnd, ok: ok}
	}
	return out
}

type index struct {
	roles   map[int]string
	samples map[int][]protocol.TCPRecord
}

func newIndex(sp *protocol.Spool) *index {
	idx := &index{roles: map[int]string{}, samples: map[int][]protocol.TCPRecord{}}
	for _, c := range sp.Conns {
		idx.roles[c.C] = c.Role
	}
	for _, s := range sp.TCP {
		idx.samples[s.C] = append(idx.samples[s.C], s)
	}
	for c := range idx.samples {
		list := idx.samples[c]
		sort.SliceStable(list, func(i, j int) bool { return list[i].T < list[j].T })
	}
	return idx
}

func (idx *index) countRole(role string) int {
	n := 0
	for _, r := range idx.roles {
		if r == role {
			n++
		}
	}
	return n
}

func (idx *index) conns(role string) []int {
	var out []int
	for c, r := range idx.roles {
		if r == role {
			out = append(out, c)
		}
	}
	sort.Ints(out)
	return out
}

type counter func(protocol.TCPRecord) float64

func bytesAcked(s protocol.TCPRecord) float64    { return float64(s.BytesAcked) }
func bytesReceived(s protocol.TCPRecord) float64 { return float64(s.BytesReceived) }

// counterAt interpolates a cumulative counter linearly between the two samples around t, so a
// window edge that falls between samples does not move a whole sample step into the window.
func counterAt(samples []protocol.TCPRecord, t int64, f counter) float64 {
	if len(samples) == 0 {
		return 0
	}
	i := sort.Search(len(samples), func(i int) bool { return samples[i].T > t })
	if i == 0 {
		return f(samples[0])
	}
	if i == len(samples) {
		return f(samples[i-1])
	}
	a, b := samples[i-1], samples[i]
	if b.T <= a.T {
		return f(b)
	}
	return f(a) + (f(b)-f(a))*float64(t-a.T)/float64(b.T-a.T)
}

func bytesBetween(idx *index, role string, from, to int64, f counter) float64 {
	total := 0.0
	for _, c := range idx.conns(role) {
		s := idx.samples[c]
		total += counterAt(s, to, f) - counterAt(s, from, f)
	}
	return total
}

func mbps(bytes float64, seconds float64) float64 {
	if seconds <= 0 {
		return math.NaN()
	}
	return bytes * 8 / seconds / 1e6
}

func throughput(idx *index, role string, w window, skipUs int64, f counter) (mean, steady, p10, p90 *float64) {
	mean = finite(mbps(bytesBetween(idx, role, w.start, w.end, f), w.duration()))
	steadyStart := w.start + skipUs
	if steadyStart >= w.end {
		return mean, nil, nil, nil
	}
	steady = finite(mbps(bytesBetween(idx, role, steadyStart, w.end, f), float64(w.end-steadyStart)/1e6))
	var cells []float64
	for t := steadyStart; t+seriesCellUs <= w.end; t += seriesCellUs {
		cells = append(cells, mbps(bytesBetween(idx, role, t, t+seriesCellUs, f), seriesCellUs/1e6))
	}
	if len(cells) > 0 {
		p10 = finite(stats.Quantile(0.10, cells))
		p90 = finite(stats.Quantile(0.90, cells))
	}
	return mean, steady, p10, p90
}

// tcpEfficiency follows RFC 6349 §4.2; tcpi_bytes_sent already includes retransmitted bytes,
// matching the RFC's "Transmitted Bytes". No approximation when the kernel lacks the counters.
func tcpEfficiency(idx *index, w window) *float64 {
	var sent, retrans float64
	for _, c := range idx.conns("dl") {
		s := idx.samples[c]
		if len(s) == 0 || s[0].BytesSent == nil || s[0].BytesRetrans == nil {
			return nil
		}
		sent += counterAt(s, w.end, func(r protocol.TCPRecord) float64 { return float64(*r.BytesSent) }) -
			counterAt(s, w.start, func(r protocol.TCPRecord) float64 { return float64(*r.BytesSent) })
		retrans += counterAt(s, w.end, func(r protocol.TCPRecord) float64 { return float64(*r.BytesRetrans) }) -
			counterAt(s, w.start, func(r protocol.TCPRecord) float64 { return float64(*r.BytesRetrans) })
	}
	if sent <= 0 {
		return nil
	}
	return finite((sent - retrans) / sent * 100)
}

// A TCP probe is never lost, only delayed: a reply after the timeout still measures the path, so
// it stays in the RTT statistics and only counts towards the timeout share (probeLossPct).
type probeSample struct {
	seq   int
	tSent int64
	rttMs float64
	lost  bool
	late  bool
}

func probeRtts(probes []protocol.ProbeRecord, timeoutUs int64) map[string][]probeSample {
	out := map[string][]probeSample{}
	for _, p := range probes {
		ps := probeSample{seq: p.Seq, tSent: p.TSent, lost: true}
		if p.TRecv != nil {
			ps.lost = false
			ps.late = *p.TRecv-p.TSent > timeoutUs
			ps.rttMs = float64(*p.TRecv-p.TSent) / 1000
		}
		out[p.Phase] = append(out[p.Phase], ps)
	}
	for k := range out {
		list := out[k]
		sort.Slice(list, func(i, j int) bool { return list[i].seq < list[j].seq })
	}
	return out
}

func latency(r *Result, probes []protocol.ProbeRecord, phases map[string]window, skipUs, timeoutUs int64) {
	byPhase := probeRtts(probes, timeoutUs)
	total, lost := 0, 0
	for _, list := range byPhase {
		for _, p := range list {
			total++
			if p.lost || p.late {
				lost++
			}
		}
	}
	if total > 0 {
		r.ProbeLossPct = finite(float64(lost) / float64(total) * 100)
	}
	idle := received(byPhase[protocol.PhaseIdle], math.MinInt64, math.MaxInt64)
	if len(idle) > 0 {
		r.RttIdleMin = finite(stats.Min(idle))
		r.RttIdleP50 = finite(stats.Quantile(0.5, idle))
		r.RttIdleP95 = finite(stats.Quantile(0.95, idle))
	}
	if j, ok := rfc3550Jitter(byPhase[protocol.PhaseIdle]); ok {
		r.JitterMs = finite(j)
	}
	if w := phases[protocol.PhaseDownload]; w.ok {
		r.RttDlP50, r.RttDlP95, r.RttDlMean = loaded(byPhase[protocol.PhaseDownload], w, skipUs)
		r.BufferDelayPctDl = bufferDelay(r.RttDlMean, r.RttIdleMin)
	}
	if w := phases[protocol.PhaseUpload]; w.ok {
		r.RttUlP50, r.RttUlP95, r.RttUlMean = loaded(byPhase[protocol.PhaseUpload], w, skipUs)
		r.BufferDelayPctUl = bufferDelay(r.RttUlMean, r.RttIdleMin)
	}
}

func received(list []probeSample, from, to int64) []float64 {
	var out []float64
	for _, p := range list {
		if !p.lost && p.tSent >= from && p.tSent <= to {
			out = append(out, p.rttMs)
		}
	}
	return out
}

func loaded(list []probeSample, w window, skipUs int64) (p50, p95, mean *float64) {
	rtts := received(list, w.start+skipUs, w.end)
	if len(rtts) == 0 {
		return nil, nil, nil
	}
	return finite(stats.Quantile(0.5, rtts)), finite(stats.Quantile(0.95, rtts)), finite(stats.Mean(rtts))
}

// bufferDelay is RFC 6349 §4.3 with baseline = minimum idle RTT. The RFC averages one RTT per
// second; probes here come every 100 ms, so the average is the arithmetic mean over samples.
func bufferDelay(loadedMean, baseline *float64) *float64 {
	if loadedMean == nil || baseline == nil || *baseline <= 0 {
		return nil
	}
	return finite((*loadedMean - *baseline) / *baseline * 100)
}

// rfc3550Jitter applies RFC 3550 §6.4.1 to consecutive received idle probes, using RTT
// differences instead of one-way transit differences because the clocks are not synchronised.
func rfc3550Jitter(list []probeSample) (float64, bool) {
	j := 0.0
	steps := 0
	for i := 1; i < len(list); i++ {
		prev, cur := list[i-1], list[i]
		if prev.lost || cur.lost || cur.seq != prev.seq+1 {
			continue
		}
		d := math.Abs(cur.rttMs - prev.rttMs)
		j += (d - j) / 16
		steps++
	}
	return j, steps > 0
}

func clientMetrics(r *Result, records []protocol.ClientRecord) {
	for _, rec := range records {
		switch rec.Kind {
		case "browse":
			var b protocol.BrowsePayload
			if json.Unmarshal(rec.Payload, &b) == nil {
				runs := positive(b.RunsMs)
				if len(runs) > 0 {
					r.BrowseMsMedian = finite(stats.Median(runs))
				}
			}
		case "stream":
			var s protocol.StreamPayload
			if json.Unmarshal(rec.Payload, &s) == nil && (s.StartupMs != nil || s.MaxLevel != nil) {
				if s.StartupMs != nil {
					r.StreamStartupMs = finite(*s.StartupMs)
				}
				r.StreamStalls = ptr(s.Stalls)
				r.StreamStallMs = finite(s.StallMs)
				r.StreamMaxLevel = s.MaxLevel
				r.StreamNativeHls = &s.NativeHls
			}
		}
	}
}

func positive(values []float64) []float64 {
	var out []float64
	for _, v := range values {
		if v > 0 && !math.IsInf(v, 0) && !math.IsNaN(v) {
			out = append(out, v)
		}
	}
	return out
}

func dataUsedMb(idx *index, httpRecords []protocol.HTTPRecord) float64 {
	total := 0.0
	for c, list := range idx.samples {
		if len(list) == 0 || idx.roles[c] == "" {
			continue
		}
		total += float64(list[len(list)-1].AppBytes)
	}
	for _, h := range httpRecords {
		total += float64(h.Bytes)
	}
	return total / 1e6
}

func finite(v float64) *float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return nil
	}
	return &v
}

func ptr[T any](v T) *T { return &v }
