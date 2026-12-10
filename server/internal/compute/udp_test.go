package compute

import (
	"sort"
	"testing"

	"github.com/statelite/statelite/server/internal/protocol"
)

func TestUDPLossAndPDV(t *testing.T) {
	sp := syntheticSpool(protocol.ModeSpeed)
	sp.Header.Prm.UDPTimeoutMs = 3000
	var received []int
	var idleRtts []float64
	for seq := 1; seq <= 1500; seq++ {
		p := protocol.UDPProbeRecord{Seq: seq, TSent: int64(seq) * 5000}
		rttUs := int64(40_000 + (seq-1)*10)
		arrived, echoed := true, true
		switch {
		case seq <= 1100:
			p.Phase = protocol.PhaseIdle
			if seq%100 == 0 {
				echoed = false
			}
			if seq == 1 {
				rttUs = 3_500_000
			}
		case seq <= 1300:
			p.Phase = protocol.PhaseDownload
			if seq%10 == 0 {
				echoed = false
				arrived = seq%40 != 0
			}
		default:
			p.Phase = protocol.PhaseUpload
		}
		if echoed {
			p.TRecv = i64(p.TSent + rttUs)
			if p.Phase == protocol.PhaseIdle && rttUs <= 3_000_000 {
				idleRtts = append(idleRtts, float64(rttUs)/1000)
			}
		}
		if arrived {
			received = append(received, seq)
		}
		sp.UDPProbes = append(sp.UDPProbes, p)
	}
	sp.UDPReport = &protocol.UDPReportRecord{Received: protocol.EncodeReceived(received)}
	r := Compute(sp)

	eq(t, "lossIdle", r.LossIdlePct, 12.0/1100*100)
	eq(t, "lossDl", r.LossDlPct, 20.0/200*100)
	eq(t, "lossUl", r.LossUlPct, 0)
	// 5 download probes (multiples of 40) never reached the browser; 1500-5 arrived, 1500-12-20 came back.
	eq(t, "lossDown", r.LossDownPct, 5.0/1500*100)
	eq(t, "lossUp", r.LossUpPct, float64(1495-1468)/1495*100)

	sort.Float64s(idleRtts)
	if len(idleRtts) != 1088 {
		t.Fatalf("idle samples %d", len(idleRtts))
	}
	h := float64(len(idleRtts)-1) * 0.999
	k := int(h)
	want := idleRtts[k] + (h-float64(k))*(idleRtts[k+1]-idleRtts[k]) - idleRtts[0]
	eq(t, "pdv", r.PdvMs, want)
}

func TestPDVNeedsEnoughSamples(t *testing.T) {
	sp := syntheticSpool(protocol.ModeSpeed)
	sp.Header.Prm.UDPTimeoutMs = 3000
	for seq := 1; seq <= minPdvSamples-1; seq++ {
		p := protocol.UDPProbeRecord{Seq: seq, Phase: protocol.PhaseIdle, TSent: int64(seq) * 5000}
		p.TRecv = i64(p.TSent + 40_000)
		sp.UDPProbes = append(sp.UDPProbes, p)
	}
	r := Compute(sp)
	if r.PdvMs != nil {
		t.Fatalf("pdv %v from %d samples", *r.PdvMs, minPdvSamples-1)
	}
	eq(t, "lossIdle", r.LossIdlePct, 0)
	if r.LossDownPct != nil {
		t.Fatal("directional loss without a browser report")
	}
}
