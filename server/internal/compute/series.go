package compute

import (
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/stats"
)

func sessionEnd(sp *protocol.Spool) int64 {
	if sp.End != nil {
		return sp.End.T
	}
	var end int64
	for _, p := range sp.Phases {
		end = max(end, p.TEnd)
	}
	return end
}

func phaseAt(sp *protocol.Spool, t int64) string {
	for _, p := range sp.Phases {
		if t >= p.TStart && t < p.TEnd {
			return p.Name
		}
	}
	return ""
}

func buildSeries(sp *protocol.Spool, idx *index, phases map[string]window, timeoutUs int64) Series {
	end := sessionEnd(sp)
	byPhase := probeRtts(sp.Probes, timeoutUs)
	var all []probeSample
	for _, list := range byPhase {
		all = append(all, list...)
	}
	s := Series{}
	for t := int64(0); t < end; t += seriesCellUs {
		cellEnd := t + seriesCellUs
		s.TMs = append(s.TMs, float64(t)/1000)
		s.Phase = append(s.Phase, phaseAt(sp, t))
		s.DlMbps = append(s.DlMbps, cellThroughput(idx, "dl", phases[protocol.PhaseDownload], t, cellEnd, bytesAcked))
		s.UlMbps = append(s.UlMbps, cellThroughput(idx, "ul", phases[protocol.PhaseUpload], t, cellEnd, bytesReceived))
		var rtts []float64
		for _, p := range all {
			if !p.lost && p.tSent >= t && p.tSent < cellEnd {
				rtts = append(rtts, p.rttMs)
			}
		}
		if len(rtts) > 0 {
			s.RttMs = append(s.RttMs, finite(stats.Median(rtts)))
		} else {
			s.RttMs = append(s.RttMs, nil)
		}
	}
	return s
}

func cellThroughput(idx *index, role string, w window, from, to int64, f counter) *float64 {
	if !w.ok || to <= w.start || from >= w.end {
		return nil
	}
	from, to = max(from, w.start), min(to, w.end)
	// Byte counters move in sample steps; a sliver of a cell at a phase edge would divide a whole step by a few ms.
	if to-from < seriesCellUs/2 {
		return nil
	}
	return finite(mbps(bytesBetween(idx, role, from, to, f), float64(to-from)/1e6))
}

type GridRow struct {
	TUs          int64
	Phase        string
	DlMbps       *float64
	UlMbps       *float64
	ActiveConns  int
	TCPRttMedian *float64
	RetransDelta *float64
	ProbeCount   int
	ProbeRttMs   *float64
	ProbeLost    int
}

// Grid builds the 100 ms sample CSV rows of docs/06-api.md §6.2.
func Grid(sp *protocol.Spool) []GridRow {
	idx := newIndex(sp)
	cellUs := int64(max(sp.Header.Prm.SampleIntervalMs, 1)) * 1000
	timeoutUs := int64(sp.Header.Prm.ProbeTimeoutMs) * 1000
	end := sessionEnd(sp)
	byPhase := probeRtts(sp.Probes, timeoutUs)
	var rows []GridRow
	for t := int64(0); t < end; t += cellUs {
		cellEnd := t + cellUs
		row := GridRow{TUs: t, Phase: phaseAt(sp, t)}
		var dlBytes, ulBytes, retrans float64
		var hasDl, hasUl, hasRetrans bool
		var tcpRtts []float64
		for _, c := range sp.Conns {
			if c.TOpen < cellEnd && c.TClose > t {
				row.ActiveConns++
			}
			samples := idx.samples[c.C]
			if len(samples) == 0 || c.TOpen >= cellEnd || c.TClose <= t {
				continue
			}
			if c.Role == "dl" {
				dlBytes += counterAt(samples, cellEnd, bytesAcked) - counterAt(samples, t, bytesAcked)
				hasDl = true
			} else {
				ulBytes += counterAt(samples, cellEnd, bytesReceived) - counterAt(samples, t, bytesReceived)
				hasUl = true
			}
			if samples[0].BytesRetrans != nil {
				f := func(r protocol.TCPRecord) float64 { return float64(*r.BytesRetrans) }
				retrans += counterAt(samples, cellEnd, f) - counterAt(samples, t, f)
				hasRetrans = true
			}
			for _, s := range samples {
				if s.T >= t && s.T < cellEnd {
					tcpRtts = append(tcpRtts, float64(s.RttUs)/1000)
				}
			}
		}
		if hasDl {
			row.DlMbps = finite(mbps(dlBytes, float64(cellUs)/1e6))
		}
		if hasUl {
			row.UlMbps = finite(mbps(ulBytes, float64(cellUs)/1e6))
		}
		if hasRetrans {
			row.RetransDelta = finite(retrans)
		}
		if len(tcpRtts) > 0 {
			row.TCPRttMedian = finite(stats.Median(tcpRtts))
		}
		var probeRtt []float64
		for _, list := range byPhase {
			for _, p := range list {
				if p.tSent >= t && p.tSent < cellEnd {
					row.ProbeCount++
					if p.lost {
						row.ProbeLost++
					} else {
						probeRtt = append(probeRtt, p.rttMs)
					}
				}
			}
		}
		if len(probeRtt) > 0 {
			row.ProbeRttMs = finite(stats.Median(probeRtt))
		}
		rows = append(rows, row)
	}
	return rows
}
