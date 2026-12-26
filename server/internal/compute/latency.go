package compute

import (
	"math"
	"sort"

	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/stats"
)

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
		r.RttIdleMean = finite(stats.Mean(idle))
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
