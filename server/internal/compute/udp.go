package compute

import (
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/stats"
)

const minPdvSamples = 1001

// udpMetrics derives packet loss and PDV from the UDP probe stream (docs/05 §8.2).
// Round-trip loss per phase follows RFC 6673 with Tmax = udpTimeoutMs. With the browser's report,
// one-way loss follows RFC 7680: downstream = sent but never received by the browser, upstream =
// received by the browser but whose echo never returned. A late echo is round-trip loss under Tmax
// but proves both legs delivered, as IRTT counts it.
func udpMetrics(r *Result, sp *protocol.Spool) {
	if len(sp.UDPProbes) == 0 {
		return
	}
	tmaxUs := int64(sp.Header.Prm.UDPTimeoutMs) * 1000
	back := func(p protocol.UDPProbeRecord) bool { return p.TRecv != nil && *p.TRecv-p.TSent <= tmaxUs }
	r.LossIdlePct = phaseLoss(sp.UDPProbes, protocol.PhaseIdle, back)
	r.LossDlPct = phaseLoss(sp.UDPProbes, protocol.PhaseDownload, back)
	r.LossUlPct = phaseLoss(sp.UDPProbes, protocol.PhaseUpload, back)
	if sp.UDPReport != nil {
		if has, ok := protocol.DecodeReceived(sp.UDPReport.Received); ok {
			r.LossDownPct, r.LossUpPct = directionalLoss(sp.UDPProbes, has)
		}
	}
	var rtts []float64
	for _, p := range sp.UDPProbes {
		if p.Phase == protocol.PhaseIdle && back(p) {
			rtts = append(rtts, float64(*p.TRecv-p.TSent)/1000)
		}
	}
	if len(rtts) >= minPdvSamples {
		r.PdvMs = finite(rfc5481PDV(rtts))
	}
}

func phaseLoss(probes []protocol.UDPProbeRecord, phase string, back func(protocol.UDPProbeRecord) bool) *float64 {
	sent, lost := 0, 0
	for _, p := range probes {
		if p.Phase != phase {
			continue
		}
		sent++
		if !back(p) {
			lost++
		}
	}
	if sent == 0 {
		return nil
	}
	return finite(float64(lost) / float64(sent) * 100)
}

// directionalLoss returns nil when the browser's report misses a probe whose echo came back: the
// report is then incomplete and cannot split the loss.
func directionalLoss(probes []protocol.UDPProbeRecord, has func(int) bool) (down, up *float64) {
	sent, arrived, returned := 0, 0, 0
	for _, p := range probes {
		sent++
		echoed := p.TRecv != nil
		if !has(p.Seq) {
			if echoed {
				return nil, nil
			}
			continue
		}
		arrived++
		if echoed {
			returned++
		}
	}
	down = finite(float64(sent-arrived) / float64(sent) * 100)
	if arrived > 0 {
		up = finite(float64(arrived-returned) / float64(arrived) * 100)
	}
	return down, up
}

// rfc5481PDV is the 99.9th percentile minus the minimum (RFC 5481 §4.2, §11). It needs at least
// 1001 samples: with fewer, the R-7 99.9th percentile is the maximum and PDV becomes the range.
func rfc5481PDV(rtts []float64) float64 {
	return stats.Quantile(0.999, rtts) - stats.Min(rtts)
}
