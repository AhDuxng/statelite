package aggregate

import (
	"hash/fnv"
	"math"
	"sort"
	"strconv"
	"time"

	"github.com/statelite/statelite/server/internal/stats"
	"github.com/statelite/statelite/server/internal/store"
)

const (
	// MinCompareDevices applies only to the comparison box (F08). The map and reports publish a median from the first
	// device and show the device count beside it (owner decision 09/12/2026, docs/09-data-quality-stats.md §1).
	MinCompareDevices = 5
	// MinCIDevices: below 6 devices a percentile bootstrap of the median is not meaningful, so no interval is published.
	MinCIDevices      = 6
	BootstrapResample = 2000
	CountryVN         = "VN"
)

var Windows = []int{30, 90, MaxWindowDays}

type Metric struct {
	Name  string
	Value func(store.StatRow) *float64
}

var Metrics = []Metric{
	{"dl_mbps", func(r store.StatRow) *float64 { return r.DlMbps }},
	{"ul_mbps", func(r store.StatRow) *float64 { return r.UlMbps }},
	{"rtt_idle_ms", func(r store.StatRow) *float64 { return r.RttIdleMs }},
	{"rtt_dl_ms", func(r store.StatRow) *float64 { return r.RttDlMs }},
	{"jitter_ms", func(r store.StatRow) *float64 { return r.JitterMs }},
}

func MetricByName(name string) (Metric, bool) {
	for _, m := range Metrics {
		if m.Name == name {
			return m, true
		}
	}
	return Metric{}, false
}

func countryMatches(r store.StatRow) bool {
	return r.CountryCode != nil && r.GeofeedCountry != nil && *r.CountryCode == *r.GeofeedCountry
}

func scopeCodes(r store.StatRow) []string {
	if r.CountryCode == nil {
		if r.NetLabel == "starlink_vn" && r.GeofeedCountry != nil && *r.GeofeedCountry == CountryVN {
			return []string{CountryVN}
		}
		return nil
	}
	if !countryMatches(r) {
		return nil
	}
	country := *r.CountryCode
	if country == CountryVN {
		if r.NetLabel != "starlink_vn" {
			return nil
		}
		codes := []string{CountryVN}
		if r.ProvinceCode != nil {
			codes = append(codes, *r.ProvinceCode)
		}
		return codes
	}
	return []string{country}
}

func deviceValues(rows []store.StatRow, metric Metric) map[string][]float64 {
	values := map[string][]float64{}
	for _, r := range rows {
		if v := metric.Value(r); v != nil && !math.IsNaN(*v) {
			values[r.DeviceID] = append(values[r.DeviceID], *v)
		}
	}
	return values
}

func DeviceMedians(rows []store.StatRow, metric Metric) map[string]float64 {
	values := deviceValues(rows, metric)
	out := make(map[string]float64, len(values))
	for d, vs := range values {
		out[d] = stats.Median(vs)
	}
	return out
}

func Seed(parts ...string) uint64 {
	h := fnv.New64a()
	for _, p := range parts {
		h.Write([]byte(p))
		h.Write([]byte{0})
	}
	return h.Sum64()
}

func Compute(rows []store.StatRow, now time.Time) []store.Aggregate {
	var out []store.Aggregate
	for _, w := range Windows {
		start := now.AddDate(0, 0, -w)
		byScope := map[string][]store.StatRow{}
		for _, r := range rows {
			if r.CreatedAt.Before(start) {
				continue
			}
			for _, code := range scopeCodes(r) {
				byScope[code] = append(byScope[code], r)
			}
		}
		codes := make([]string, 0, len(byScope))
		for c := range byScope {
			codes = append(codes, c)
		}
		sort.Strings(codes)
		for _, code := range codes {
			scoped := byScope[code]
			topNode := topNodeID(scoped)
			for _, m := range Metrics {
				out = append(out, summarize(code, w, m, scoped, start, now, topNode))
			}
		}
	}
	return out
}

func summarize(code string, window int, m Metric, rows []store.StatRow, start, end time.Time, topNode *string) store.Aggregate {
	medians := DeviceMedians(rows, m)
	sessions := 0
	for _, r := range rows {
		if m.Value(r) != nil {
			sessions++
		}
	}
	agg := store.Aggregate{Code: code, WindowDays: window, Metric: m.Name, NDevices: len(medians), NSessions: sessions, TopNodeID: topNode, PeriodStart: start, PeriodEnd: end}
	if len(medians) == 0 {
		return agg
	}
	xs := sortedValues(medians)
	p10, p50, p90 := stats.QuantileR7(0.1, xs), stats.QuantileR7(0.5, xs), stats.QuantileR7(0.9, xs)
	agg.P10, agg.P50, agg.P90 = &p10, &p50, &p90
	if len(xs) >= MinCIDevices {
		ci := stats.BootstrapMedianCI(xs, BootstrapResample, Seed(code, m.Name, strconv.Itoa(window), end.UTC().Format("2006-01-02")))
		agg.CI95Lo, agg.CI95Hi = &ci.Lo, &ci.Hi
	}
	return agg
}

func sortedValues(m map[string]float64) []float64 {
	xs := make([]float64, 0, len(m))
	for _, v := range m {
		xs = append(xs, v)
	}
	sort.Float64s(xs)
	return xs
}

func topNodeID(rows []store.StatRow) *string {
	counts := map[string]int{}
	best := ""
	for _, r := range rows {
		counts[r.NodeID]++
		if counts[r.NodeID] > counts[best] || (counts[r.NodeID] == counts[best] && r.NodeID < best) {
			best = r.NodeID
		}
	}
	if best == "" {
		return nil
	}
	return &best
}

var monthMetrics = []string{"dl_mbps", "ul_mbps", "rtt_idle_ms"}

func Months(rows []store.StatRow, loc *time.Location) []store.MonthAggregate {
	byKey := map[[2]string][]store.StatRow{}
	for _, r := range rows {
		period := r.CreatedAt.In(loc).Format("2006-01")
		for _, code := range scopeCodes(r) {
			if code == CountryVN || r.ProvinceCode != nil && code == *r.ProvinceCode {
				byKey[[2]string{period, code}] = append(byKey[[2]string{period, code}], r)
			}
		}
	}
	keys := make([][2]string, 0, len(byKey))
	for k := range byKey {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool { return keys[i][0]+keys[i][1] < keys[j][0]+keys[j][1] })
	var out []store.MonthAggregate
	for _, k := range keys {
		for _, name := range monthMetrics {
			m, _ := MetricByName(name)
			medians := DeviceMedians(byKey[k], m)
			sessions := 0
			for _, r := range byKey[k] {
				if m.Value(r) != nil {
					sessions++
				}
			}
			ma := store.MonthAggregate{Period: k[0], Code: k[1], Metric: name, NDevices: len(medians), NSessions: sessions}
			if len(medians) > 0 {
				p50 := stats.QuantileR7(0.5, sortedValues(medians))
				ma.P50 = &p50
			}
			out = append(out, ma)
		}
	}
	return out
}
