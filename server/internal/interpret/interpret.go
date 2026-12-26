package interpret

import (
	"fmt"
	"os"
	"slices"

	"gopkg.in/yaml.v3"
)

var Classes = []string{"bad", "poor", "average", "good", "great"}

const (
	InputLatency       = "latencyMs"
	InputLoadedLatency = "loadedLatencyIncreaseMs"
	InputJitter        = "jitterMs"
	InputPacketLoss    = "packetLossPct"
	InputDownload      = "downloadMbps"
)

type Scale struct {
	Bounds  []float64 `yaml:"bounds" json:"bounds"`
	Points  []int     `yaml:"points" json:"points"`
	Missing *int      `yaml:"missing" json:"missing,omitempty"`
}

type Need struct {
	Key         string    `yaml:"key" json:"key"`
	Inputs      []string  `yaml:"inputs" json:"inputs"`
	ClassBounds []float64 `yaml:"classBounds" json:"classBounds"`
}

type Grading struct {
	Source string    `yaml:"source" json:"source"`
	Bounds []float64 `yaml:"bounds" json:"bounds"`
	Grades []string  `yaml:"grades" json:"grades"`
}

type Thresholds struct {
	Version     int              `yaml:"version" json:"version"`
	Provisional bool             `yaml:"provisional" json:"provisional"`
	Source      string           `yaml:"source" json:"source"`
	Scoring     map[string]Scale `yaml:"scoring" json:"scoring"`
	Needs       []Need           `yaml:"needs" json:"needs"`
	Bufferbloat *Grading         `yaml:"bufferbloat" json:"bufferbloat,omitempty"`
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
	if err := t.validate(); err != nil {
		return nil, fmt.Errorf("thresholds %s: %w", path, err)
	}
	return &t, nil
}

func (t *Thresholds) validate() error {
	for name, scale := range t.Scoring {
		if len(scale.Points) != len(scale.Bounds)+1 || !slices.IsSorted(scale.Bounds) {
			return fmt.Errorf("scoring %q: want ascending bounds and one more point than bounds", name)
		}
	}
	for _, need := range t.Needs {
		if need.Key == "" || len(need.Inputs) == 0 {
			return fmt.Errorf("need %q: key and inputs are required", need.Key)
		}
		if len(need.ClassBounds) != len(Classes)-1 || !slices.IsSorted(need.ClassBounds) {
			return fmt.Errorf("need %q: want %d ascending classBounds", need.Key, len(Classes)-1)
		}
		for _, input := range need.Inputs {
			if _, ok := t.Scoring[input]; !ok {
				return fmt.Errorf("need %q: input %q has no scoring", need.Key, input)
			}
		}
	}
	if g := t.Bufferbloat; g != nil && (g.Source == "" || len(g.Grades) != len(g.Bounds)+1 || !slices.IsSorted(g.Bounds)) {
		return fmt.Errorf("bufferbloat: want a source, ascending bounds and one more grade than bounds")
	}
	return nil
}

// Usable keeps the feature off until the values have a source the owner approved (project rule 9).
func (t *Thresholds) Usable() bool {
	return t != nil && !t.Provisional && t.Source != "" && len(t.Needs) > 0
}

type Measured struct {
	LatencyMs     *float64
	DlLoadedMs    *float64
	UlLoadedMs    *float64
	JitterMs      *float64
	PacketLossPct *float64
	DownloadMbps  *float64
	IdleMeanMs    *float64
	DlMeanMs      *float64
	UlMeanMs      *float64
}

type Rating struct {
	Key    string              `json:"key"`
	Rating string              `json:"rating"`
	Points int                 `json:"points"`
	Basis  map[string]*float64 `json:"basis"`
}

func (m Measured) inputs() map[string]*float64 {
	return map[string]*float64{
		InputLatency:       m.LatencyMs,
		InputLoadedLatency: m.loadedLatencyIncrease(),
		InputJitter:        m.JitterMs,
		InputPacketLoss:    m.PacketLossPct,
		InputDownload:      m.DownloadMbps,
	}
}

func (m Measured) loadedLatencyIncrease() *float64 {
	if m.LatencyMs == nil || (m.DlLoadedMs == nil && m.UlLoadedMs == nil) {
		return nil
	}
	var loaded float64
	switch {
	case m.DlLoadedMs == nil:
		loaded = *m.UlLoadedMs
	case m.UlLoadedMs == nil:
		loaded = *m.DlLoadedMs
	default:
		loaded = max(*m.DlLoadedMs, *m.UlLoadedMs)
	}
	increase := loaded - *m.LatencyMs
	return &increase
}

// step counts the bounds the value has reached: a value equal to a bound belongs to the next bucket, as in
// Cloudflare's scaleThreshold.
func step(bounds []float64, value float64) int {
	i := 0
	for i < len(bounds) && value >= bounds[i] {
		i++
	}
	return i
}

func (t *Thresholds) Evaluate(m Measured) []Rating {
	inputs := m.inputs()
	out := make([]Rating, 0, len(t.Needs))
	for _, need := range t.Needs {
		points, complete := 0, true
		basis := make(map[string]*float64, len(need.Inputs))
		for _, name := range need.Inputs {
			scale, value := t.Scoring[name], inputs[name]
			basis[name] = value
			switch {
			case value != nil:
				points += scale.Points[step(scale.Bounds, *value)]
			case scale.Missing != nil:
				points += *scale.Missing
			default:
				complete = false
			}
		}
		if !complete {
			continue
		}
		points = max(points, 0)
		out = append(out, Rating{Key: need.Key, Rating: Classes[step(need.ClassBounds, float64(points))], Points: points, Basis: basis})
	}
	return out
}

type BufferbloatGrade struct {
	Grade      string  `json:"grade"`
	IncreaseMs float64 `json:"increaseMs"`
	Source     string  `json:"source"`
}

// GradeBufferbloat grades the larger of the two mean latency increases under load, which needs both loaded phases.
func (t *Thresholds) GradeBufferbloat(m Measured) *BufferbloatGrade {
	g := t.Bufferbloat
	if g == nil || m.IdleMeanMs == nil || m.DlMeanMs == nil || m.UlMeanMs == nil {
		return nil
	}
	increase := max(*m.DlMeanMs, *m.UlMeanMs) - *m.IdleMeanMs
	return &BufferbloatGrade{Grade: g.Grades[step(g.Bounds, increase)], IncreaseMs: increase, Source: g.Source}
}
