package node

// Live figures are display-only previews sent with each `live` message; the stored results are
// computed by the worker from the spool (rule 1).

const liveLossSettleUs = 1_000_000

// liveJitter runs the RFC 3550 §6.4.1 estimator over consecutive probe RTTs of the current phase.
// Guarded by Session.mu.
type liveJitter struct {
	phase  string
	prevUs int64
	j      float64
	n      int
}

func (lj *liveJitter) add(phase string, rttUs int64) {
	if phase != lj.phase {
		*lj = liveJitter{phase: phase}
	}
	if lj.n > 0 {
		d := float64(rttUs - lj.prevUs)
		if d < 0 {
			d = -d
		}
		lj.j += (d/1000 - lj.j) / 16
	}
	lj.prevUs = rttUs
	lj.n++
}

func (lj *liveJitter) value(phase string) (float64, bool) {
	if lj.phase != phase || lj.n < 2 {
		return 0, false
	}
	return lj.j, true
}

// liveUDPLoss is the share of this phase's UDP probes sent over a second ago that have no echo yet.
// The stored loss waits the full udpTimeoutMs instead. Caller holds Session.mu.
func (s *Session) liveUDPLoss(phase string, now int64) *float64 {
	sent, lost := 0, 0
	for i := len(s.udpProbes) - 1; i >= 0; i-- {
		p := s.udpProbes[i]
		if p.Phase != phase {
			if sent > 0 {
				break
			}
			continue
		}
		if now-p.TSent < liveLossSettleUs {
			continue
		}
		sent++
		if p.TRecv == nil {
			lost++
		}
	}
	if sent == 0 {
		return nil
	}
	pct := float64(lost) / float64(sent) * 100
	return &pct
}

func msPtr(us int64) *float64 {
	ms := float64(us) / 1000
	return &ms
}
