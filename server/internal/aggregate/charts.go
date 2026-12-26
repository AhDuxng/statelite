package aggregate

import (
	"sort"
	"time"

	"github.com/statelite/statelite/server/internal/stats"
	"github.com/statelite/statelite/server/internal/store"
)

const (
	// MaxWindowDays is how far back published statistics look; points older than this leave the map too (F10d).
	MaxWindowDays = 730
	// MinChartTests is the smallest sample whose order statistics give the median a 95% interval (1 - 2/2^6 = 96.9%).
	MinChartTests = 6
)

type Distribution struct {
	N         int              `json:"n"`
	Median    float64          `json:"median"`
	Q1        float64          `json:"q1"`
	Q3        float64          `json:"q3"`
	P10       float64          `json:"p10"`
	P90       float64          `json:"p90"`
	Min       float64          `json:"min"`
	Max       float64          `json:"max"`
	MedianLo  *float64         `json:"medianLo"`
	MedianHi  *float64         `json:"medianHi"`
	Edges     []float64        `json:"edges"`
	Shares    []float64        `json:"shares"`
	Counts    []int            `json:"counts"`
	OpenEnded bool             `json:"openEnded"`
	CDF       []stats.CDFPoint `json:"cdf"`
}

func Distribute(s stats.Sample) *Distribution {
	n := len(s.Values)
	if n == 0 {
		return nil
	}
	h := s.Histogram()
	d := &Distribution{
		N: n, Median: s.Quantile(0.5), Q1: s.Quantile(0.25), Q3: s.Quantile(0.75), P10: s.Quantile(0.1), P90: s.Quantile(0.9),
		Min: s.Values[0], Max: s.Values[n-1], Edges: h.Edges, Shares: h.Shares, Counts: h.Counts, OpenEnded: h.OpenEnded, CDF: s.CDF(),
	}
	if ci, ok := s.MedianInterval(); ok {
		d.MedianLo, d.MedianHi = &ci.Lo, &ci.Hi
	}
	return d
}

func RowsSince(rows []store.StatRow, since *time.Time) []store.StatRow {
	if since == nil {
		return rows
	}
	return filter(rows, func(r store.StatRow) bool { return !r.CreatedAt.Before(*since) })
}

func RowsWith(rows []store.StatRow, m Metric) []store.StatRow {
	return filter(rows, func(r store.StatRow) bool { return m.Value(r) != nil })
}

func RowsByScope(rows []store.StatRow) map[string][]store.StatRow {
	out := map[string][]store.StatRow{}
	for _, r := range rows {
		for _, code := range scopeCodes(r) {
			out[code] = append(out[code], r)
		}
	}
	return out
}

func SampleOf(rows []store.StatRow, m Metric) stats.Sample {
	values := deviceValues(rows, m)
	groups := make([][]float64, 0, len(values))
	for _, v := range values {
		groups = append(groups, v)
	}
	return stats.NewSample(groups)
}

func DeviceCount(rows []store.StatRow) int {
	seen := map[string]struct{}{}
	for _, r := range rows {
		seen[r.DeviceID] = struct{}{}
	}
	return len(seen)
}

// Spread is the box of one group of tests.
type Spread struct {
	NSessions int `json:"nSessions"`
	stats.Box
}

func SpreadOf(rows []store.StatRow, m Metric) Spread {
	return Spread{NSessions: len(rows), Box: SampleOf(rows, m).Box()}
}

type RowGroup[K string | int] struct {
	Key  K
	Rows []store.StatRow
}

func GroupBy[K string | int](rows []store.StatRow, key func(store.StatRow) K) []RowGroup[K] {
	byKey := map[K][]store.StatRow{}
	for _, r := range rows {
		byKey[key(r)] = append(byKey[key(r)], r)
	}
	out := make([]RowGroup[K], 0, len(byKey))
	for k, list := range byKey {
		out = append(out, RowGroup[K]{Key: k, Rows: list})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Key < out[j].Key })
	return out
}

type SlotUnit string

const (
	SlotDay   SlotUnit = "day"
	SlotWeek  SlotUnit = "week"
	SlotMonth SlotUnit = "month"
	// maxSlots is a month of days: more boxes than that are too narrow to read on a phone.
	maxSlots = 31
)

// Start is the first day of the slot t falls in; weeks start on Monday.
func (u SlotUnit) Start(t time.Time) time.Time {
	day := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, t.Location())
	switch u {
	case SlotWeek:
		return day.AddDate(0, 0, -(int(day.Weekday())+6)%7)
	case SlotMonth:
		return day.AddDate(0, 0, 1-day.Day())
	}
	return day
}

func (u SlotUnit) next(start time.Time) time.Time {
	switch u {
	case SlotWeek:
		return start.AddDate(0, 0, 7)
	case SlotMonth:
		return start.AddDate(0, 1, 0)
	}
	return start.AddDate(0, 0, 1)
}

// SlotUnitFor is the shortest unit that covers the rows with at most maxSlots slots, empty ones included.
func SlotUnitFor(rows []store.StatRow, loc *time.Location) SlotUnit {
	if len(rows) == 0 {
		return SlotDay
	}
	first, last := rows[0].CreatedAt, rows[0].CreatedAt
	for _, r := range rows {
		if r.CreatedAt.Before(first) {
			first = r.CreatedAt
		}
		if r.CreatedAt.After(last) {
			last = r.CreatedAt
		}
	}
	for _, unit := range []SlotUnit{SlotDay, SlotWeek} {
		start := unit.Start(first.In(loc))
		for range maxSlots {
			start = unit.next(start)
		}
		if last.Before(start) {
			return unit
		}
	}
	return SlotMonth
}

// HomeScopes is the province and the country most of a device's tests belong to; either may be empty.
func HomeScopes(rows []store.StatRow) (province, country string) {
	counts := map[string]int{}
	for code, list := range RowsByScope(rows) {
		counts[code] = len(list)
	}
	for code, n := range counts {
		best := &country
		if IsProvince(code) {
			best = &province
		}
		if *best == "" || n > counts[*best] || (n == counts[*best] && code < *best) {
			*best = code
		}
	}
	return province, country
}

// IsProvince tells a province code (two digits) from a country code (two letters).
func IsProvince(code string) bool {
	return len(code) == 2 && code[0] >= '0' && code[0] <= '9'
}
