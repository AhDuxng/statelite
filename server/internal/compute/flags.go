package compute

import (
	"encoding/json"
	"sort"

	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/stats"
)

func flags(sp *protocol.Spool, idx *index, phases map[string]window) []string {
	prm := sp.Header.Prm
	set := map[string]bool{}
	dl, ul := phases[protocol.PhaseDownload], phases[protocol.PhaseUpload]
	if (dl.ok && idx.countRole("dl") < prm.DlStreams) || (ul.ok && idx.countRole("ul") < prm.UlStreams) {
		set["few_streams"] = true
	}
	if hiddenDuring(sp.ClientEvents, dl) || hiddenDuring(sp.ClientEvents, ul) {
		set["tab_hidden"] = true
	}
	if cpuBound(sp.Client) {
		set["client_cpu_bound"] = true
	}
	if tunnelSuspect(sp.Conns) {
		set["tunnel_suspect"] = true
	}
	if dl.ok && receiverLimited(idx, dl) {
		set["receiver_limited"] = true
	}
	for _, name := range protocol.PhasesForMode(sp.Header.Mode) {
		w, present := phases[name]
		if !present || !w.ok || phaseReason(sp, name) == "aborted" {
			set["partial"] = true
		}
	}
	if !protocol.IsStatsMode(sp.Header.Mode) {
		set["single_phase"] = true
	}
	out := make([]string, 0, len(set))
	for f := range set {
		out = append(out, f)
	}
	sort.Strings(out)
	return out
}

func phaseReason(sp *protocol.Spool, name string) string {
	for _, p := range sp.Phases {
		if p.Name == name {
			return p.Reason
		}
	}
	return ""
}

func hiddenDuring(events []protocol.ClientEventRecord, w window) bool {
	if !w.ok {
		return false
	}
	hidden := false
	for _, e := range events {
		if e.T > w.end {
			break
		}
		switch e.Name {
		case "visibility_hidden":
			hidden = true
			if e.T >= w.start {
				return true
			}
		case "visibility_visible":
			hidden = false
		}
	}
	return hidden
}

func cpuBound(records []protocol.ClientRecord) bool {
	for _, rec := range records {
		if rec.Kind != "env" {
			continue
		}
		var env protocol.EnvPayload
		if json.Unmarshal(rec.Payload, &env) != nil || env.LoopDelayP95Ms == nil {
			continue
		}
		if (env.Phase == protocol.PhaseDownload || env.Phase == protocol.PhaseUpload) && *env.LoopDelayP95Ms > cpuBoundLoopMs {
			return true
		}
	}
	return false
}

// tunnelSuspect marks a session whose connections negotiated an MSS below what any 1500-byte path gives. A VPN or
// other tunnel between the browser and its Starlink exit lowers the MTU the browser's host sees, and so the MSS the
// node reads; the measured path is then not Starlink alone (docs/05-measurement-protocol.md §8, "Cờ chất lượng").
func tunnelSuspect(conns []protocol.ConnRecord) bool {
	var mss []float64
	for _, c := range conns {
		if c.Mss > 0 {
			mss = append(mss, float64(c.Mss))
		}
	}
	return len(mss) > 0 && stats.Median(mss) < tunnelMssMin
}

func receiverLimited(idx *index, w window) bool {
	conns := idx.conns("dl")
	if len(conns) == 0 || w.duration() <= 0 {
		return false
	}
	limited := 0.0
	for _, c := range conns {
		s := idx.samples[c]
		f := func(r protocol.TCPRecord) float64 { return float64(r.RwndLimitedUs) }
		limited += counterAt(s, w.end, f) - counterAt(s, w.start, f)
	}
	share := limited / 1e6 / (w.duration() * float64(len(conns))) * 100
	return share > receiverLimitPct
}
