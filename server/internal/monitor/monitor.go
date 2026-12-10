package monitor

import (
	"encoding/json"
	"sort"
	"time"

	"github.com/statelite/statelite/server/internal/store"
)

// Alert conditions from docs/11-deployment.md §7.
const (
	HeartbeatLost      = 2 * time.Minute
	SpoolPendingMaxAge = 15 * time.Minute
	RefLostRounds      = 3
	RefWindow          = 10 * time.Minute
)

const (
	KindNodeDown       = "node_down"
	KindSpoolFailed    = "spool_failed"
	KindSpoolStuck     = "spool_stuck"
	KindRefUnreachable = "ref_unreachable"
)

type Finding struct {
	Kind    string         `json:"kind"`
	Subject string         `json:"subject"`
	Detail  map[string]any `json:"detail"`
}

func (f Finding) Key() string { return f.Kind + " " + f.Subject }

type heartbeat struct {
	SpoolFailed         int      `json:"spoolFailed"`
	SpoolOldestPendingS *float64 `json:"spoolOldestPendingS"`
}

func Evaluate(now time.Time, nodes []store.NodeHealth, samples []store.RefSample) []Finding {
	var out []Finding
	up := map[string]bool{}
	for _, n := range nodes {
		if !n.Enabled {
			continue
		}
		if n.LastSeenAt == nil || now.Sub(*n.LastSeenAt) > HeartbeatLost {
			detail := map[string]any{}
			if n.LastSeenAt != nil {
				detail["lastSeenAt"] = n.LastSeenAt.UTC().Format(time.RFC3339)
			}
			out = append(out, Finding{Kind: KindNodeDown, Subject: n.ID, Detail: detail})
			continue
		}
		up[n.ID] = true
		var hb heartbeat
		if len(n.LastHeartbeat) > 0 && json.Unmarshal(n.LastHeartbeat, &hb) == nil {
			if hb.SpoolFailed > 0 {
				out = append(out, Finding{Kind: KindSpoolFailed, Subject: n.ID, Detail: map[string]any{"files": hb.SpoolFailed}})
			}
			if hb.SpoolOldestPendingS != nil && *hb.SpoolOldestPendingS > SpoolPendingMaxAge.Seconds() {
				out = append(out, Finding{Kind: KindSpoolStuck, Subject: n.ID, Detail: map[string]any{"oldestPendingS": *hb.SpoolOldestPendingS}})
			}
		}
	}
	return append(out, unreachable(now, up, samples)...)
}

func unreachable(now time.Time, up map[string]bool, samples []store.RefSample) []Finding {
	byPath := map[[2]string][]store.RefSample{}
	for _, s := range samples {
		if up[s.NodeID] && now.Sub(s.At) <= RefWindow {
			key := [2]string{s.NodeID, s.Target}
			byPath[key] = append(byPath[key], s)
		}
	}
	var out []Finding
	for key, rows := range byPath {
		if len(rows) < RefLostRounds {
			continue
		}
		sort.Slice(rows, func(i, j int) bool { return rows[i].At.Before(rows[j].At) })
		last := rows[len(rows)-RefLostRounds:]
		lost := true
		for _, r := range last {
			lost = lost && r.Received == 0
		}
		if lost {
			out = append(out, Finding{Kind: KindRefUnreachable, Subject: key[0] + "/" + key[1],
				Detail: map[string]any{"since": last[0].At.UTC().Format(time.RFC3339), "rounds": RefLostRounds}})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Subject < out[j].Subject })
	return out
}
