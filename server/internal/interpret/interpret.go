package interpret

import (
	"fmt"
	"os"

	"gopkg.in/yaml.v3"
)

type Need struct {
	Provisional    bool     `yaml:"provisional" json:"provisional"`
	Source         *string  `yaml:"source" json:"source"`
	MinDlMbps      *float64 `yaml:"minDlMbps" json:"minDlMbps,omitempty"`
	MinUlMbps      *float64 `yaml:"minUlMbps" json:"minUlMbps,omitempty"`
	MaxRttIdleMs   *float64 `yaml:"maxRttIdleMs" json:"maxRttIdleMs,omitempty"`
	MaxRttLoadedMs *float64 `yaml:"maxRttLoadedMs" json:"maxRttLoadedMs,omitempty"`
	MaxJitterMs    *float64 `yaml:"maxJitterMs" json:"maxJitterMs,omitempty"`
}

type Thresholds struct {
	Version int             `yaml:"version" json:"version"`
	Needs   map[string]Need `yaml:"needs" json:"needs"`
}

func Load(path string) (*Thresholds, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read thresholds: %w", err)
	}
	var t Thresholds
	if err := yaml.Unmarshal(raw, &t); err != nil {
		return nil, fmt.Errorf("parse thresholds: %w", err)
	}
	return &t, nil
}

type Measured struct {
	DlMbps      *float64
	UlMbps      *float64
	RttIdleMs   *float64
	RttLoadedMs *float64
	JitterMs    *float64
}

type Rating struct {
	Key    string              `json:"key"`
	Rating string              `json:"rating"`
	Basis  map[string]*float64 `json:"basis"`
}

var NeedOrder = []string{"browsing", "music", "stream4k", "videoCall", "cloudSync", "gaming"}

// Evaluate never invents a threshold: a need without a sourced, approved value is "unknown".
func (t *Thresholds) Evaluate(m Measured) []Rating {
	out := make([]Rating, 0, len(NeedOrder))
	for _, key := range NeedOrder {
		need, ok := t.Needs[key]
		r := Rating{Key: key, Rating: "unknown", Basis: map[string]*float64{
			"dlMbps": m.DlMbps, "ulMbps": m.UlMbps, "rttIdleMs": m.RttIdleMs, "rttLoadedMs": m.RttLoadedMs, "jitterMs": m.JitterMs,
		}}
		if ok && !need.Provisional && need.Source != nil {
			r.Rating = need.rate(m)
		}
		out = append(out, r)
	}
	return out
}

func (n Need) rate(m Measured) string {
	checks := 0
	pass := true
	check := func(limit, value *float64, atLeast bool) {
		if limit == nil {
			return
		}
		checks++
		if value == nil || (atLeast && *value < *limit) || (!atLeast && *value > *limit) {
			pass = false
		}
	}
	check(n.MinDlMbps, m.DlMbps, true)
	check(n.MinUlMbps, m.UlMbps, true)
	check(n.MaxRttIdleMs, m.RttIdleMs, false)
	check(n.MaxRttLoadedMs, m.RttLoadedMs, false)
	check(n.MaxJitterMs, m.JitterMs, false)
	if checks == 0 {
		return "unknown"
	}
	if pass {
		return "good"
	}
	return "poor"
}
