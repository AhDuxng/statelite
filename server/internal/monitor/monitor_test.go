package monitor

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/statelite/statelite/server/internal/store"
)

func at(now time.Time, ago time.Duration) *time.Time {
	t := now.Add(-ago)
	return &t
}

func keys(fs []Finding) []string {
	out := make([]string, len(fs))
	for i, f := range fs {
		out[i] = f.Key()
	}
	return out
}

func equal(t *testing.T, got []Finding, want ...string) {
	t.Helper()
	g := keys(got)
	if len(g) != len(want) {
		t.Fatalf("got %v, want %v", g, want)
	}
	for i := range g {
		if g[i] != want[i] {
			t.Fatalf("got %v, want %v", g, want)
		}
	}
}

func TestNodeChecks(t *testing.T) {
	now := time.Date(2026, 12, 9, 10, 0, 0, 0, time.UTC)
	nodes := []store.NodeHealth{
		{ID: "hn1", Enabled: true, LastSeenAt: at(now, 3*time.Minute), LastHeartbeat: json.RawMessage(`{"spoolFailed":2}`)},
		{ID: "off", Enabled: false},
		{ID: "never", Enabled: true},
		{ID: "sg1", Enabled: true, LastSeenAt: at(now, 20*time.Second), LastHeartbeat: json.RawMessage(`{"spoolFailed":1,"spoolOldestPendingS":901}`)},
		{ID: "sg2", Enabled: true, LastSeenAt: at(now, 20*time.Second), LastHeartbeat: json.RawMessage(`{"spoolFailed":0,"spoolOldestPendingS":899}`)},
	}
	equal(t, Evaluate(now, nodes, nil), "node_down hn1", "node_down never", "spool_failed sg1", "spool_stuck sg1")
}

func TestRefUnreachableNeedsThreeLostRoundsInWindow(t *testing.T) {
	now := time.Date(2026, 12, 9, 10, 0, 0, 0, time.UTC)
	nodes := []store.NodeHealth{
		{ID: "sg1", Enabled: true, LastSeenAt: at(now, 10*time.Second)},
		{ID: "hn1", Enabled: true, LastSeenAt: at(now, 5*time.Minute)},
	}
	sample := func(node, target string, ago time.Duration, received int) store.RefSample {
		return store.RefSample{NodeID: node, Target: target, At: now.Add(-ago), Sent: 5, Received: received}
	}
	samples := []store.RefSample{
		sample("sg1", "hn1", 90*time.Second, 0), sample("sg1", "hn1", 30*time.Second, 0), sample("sg1", "hn1", 60*time.Second, 0),
		sample("sg1", "hn1", 120*time.Second, 5),
		sample("sg1", "anchor", 30*time.Second, 0), sample("sg1", "anchor", 60*time.Second, 1), sample("sg1", "anchor", 90*time.Second, 0),
		sample("sg1", "old", 11*time.Minute, 0), sample("sg1", "old", 30*time.Second, 0), sample("sg1", "old", 60*time.Second, 0),
		sample("hn1", "sg1", 30*time.Second, 0), sample("hn1", "sg1", 60*time.Second, 0), sample("hn1", "sg1", 90*time.Second, 0),
	}
	got := Evaluate(now, nodes, samples)
	equal(t, got, "node_down hn1", "ref_unreachable sg1/hn1")
	if got[1].Detail["since"] != "2026-12-09T09:58:30Z" {
		t.Fatalf("since %v", got[1].Detail["since"])
	}
}
