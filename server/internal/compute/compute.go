package compute

import (
	"encoding/json"
	"math"
	"slices"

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
	RttIdleMean        *float64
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
	DlLimitNetworkPct  *float64
	DlLimitReceiverPct *float64
	DlLimitSenderPct   *float64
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

	var limits *limitShares
	if dl.ok {
		r.DlMbpsMean, r.DlMbpsSteady, r.DlMbpsP10, r.DlMbpsP90 = throughput(idx, "dl", dl, skipUs, bytesAcked)
		r.DlStreamsUsed = ptr(idx.countRole("dl"))
		r.TCPEfficiencyPctDl = tcpEfficiency(idx, dl)
		limits = downloadLimits(idx, dl)
	}
	if limits != nil {
		r.DlLimitNetworkPct, r.DlLimitReceiverPct, r.DlLimitSenderPct = &limits.networkPct, &limits.receiverPct, &limits.senderPct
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
	r.Flags = flags(sp, idx, phases, limits)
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

func finite(v float64) *float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return nil
	}
	return &v
}

func ptr[T any](v T) *T { return &v }
