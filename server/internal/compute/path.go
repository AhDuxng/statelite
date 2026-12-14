package compute

import (
	"math"

	"github.com/statelite/statelite/server/internal/protocol"
)

const (
	minHopReplies = 2
	// 4 × 450 km / c: an access leg shorter than this cannot include a satellite hop.
	minAccessMs = 6.0
)

type hopRtt struct {
	min float64
	n   int
}

// pathMetrics splits idle RTT at the Starlink PoP (docs/05 §8.2). popRtt is the minimum RTT to the
// deepest AS14593 point that answered at least minHopReplies times: the Echo Reply of the client's
// public address when it is the CGNAT at the PoP, else the deepest router's Time Exceeded.
// accessRtt = complete-path minimum − popRtt: device ↔ PoP through Wi-Fi/LAN, dish and satellite.
// A candidate leaving less than minAccessMs for access sits behind the dish and is rejected.
func pathMetrics(r *Result, sp *protocol.Spool) {
	complete := completePathMin(r, sp)
	if math.IsInf(complete, 1) || len(sp.Hops) == 0 {
		return
	}
	var dest hopRtt
	routers := map[int]*hopRtt{}
	for _, h := range sp.Hops {
		if h.TRecv == nil || !h.Starlink {
			continue
		}
		var agg *hopRtt
		switch h.Reply {
		case "dest":
			agg = &dest
		case "router":
			if routers[h.TTL] == nil {
				routers[h.TTL] = &hopRtt{}
			}
			agg = routers[h.TTL]
		default:
			continue
		}
		rtt := float64(*h.TRecv-h.TSent) / 1000
		if agg.n == 0 || rtt < agg.min {
			agg.min = rtt
		}
		agg.n++
	}
	candidates := []hopRtt{dest}
	deepest := 0
	for ttl, agg := range routers {
		if agg.n >= minHopReplies && ttl > deepest {
			deepest = ttl
		}
	}
	if deepest > 0 {
		candidates = append(candidates, *routers[deepest])
	}
	for _, c := range candidates {
		if c.n < minHopReplies || c.min <= 0 || complete-c.min < minAccessMs {
			continue
		}
		r.PopRttMs, r.AccessRttMs = finite(c.min), finite(complete-c.min)
		return
	}
}

// completePathMin is the lowest idle RTT seen by either probe stream, the best estimate of the
// device ↔ node propagation floor.
func completePathMin(r *Result, sp *protocol.Spool) float64 {
	low := math.Inf(1)
	if r.RttIdleMin != nil {
		low = *r.RttIdleMin
	}
	for _, p := range sp.UDPProbes {
		if p.Phase == protocol.PhaseIdle && p.TRecv != nil {
			low = min(low, float64(*p.TRecv-p.TSent)/1000)
		}
	}
	return low
}
