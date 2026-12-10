package aggregate

import (
	"time"

	"github.com/statelite/statelite/server/internal/stats"
	"github.com/statelite/statelite/server/internal/store"
)

type CompareInput struct {
	DeviceID      string
	ProvinceCode  *string
	Scope         string
	Metric        Metric
	LowerIsBetter bool
	Value         *float64
	Now           time.Time
	Location      *time.Location
}

type Group struct {
	Key       string
	Median    float64
	NDevices  int
	NSessions int
}

type CompareResult struct {
	ScopeUsed  string
	Percentile *float64
	NDevices   int
	Groups     []Group
	MonthMax   *float64
	MonthMaxN  int
}

func Compare(rows []store.StatRow, in CompareInput) CompareResult {
	since := in.Now.AddDate(0, 0, -30)
	inScope := func(r store.StatRow, scope string) bool {
		if r.CreatedAt.Before(since) {
			return false
		}
		for _, c := range scopeCodes(r) {
			if c == scope {
				return true
			}
		}
		return false
	}
	scope := CountryVN
	if in.Scope == "province" && in.ProvinceCode != nil {
		scope = *in.ProvinceCode
	}
	scoped := filter(rows, func(r store.StatRow) bool { return inScope(r, scope) })
	others := filter(scoped, func(r store.StatRow) bool { return r.DeviceID != in.DeviceID })
	if scope != CountryVN && len(DeviceMedians(others, in.Metric)) < MinCompareDevices {
		scope = CountryVN
		scoped = filter(rows, func(r store.StatRow) bool { return inScope(r, scope) })
		others = filter(scoped, func(r store.StatRow) bool { return r.DeviceID != in.DeviceID })
	}
	res := CompareResult{ScopeUsed: "vn"}
	if scope != CountryVN {
		res.ScopeUsed = "province"
	}
	otherMedians := DeviceMedians(others, in.Metric)
	res.NDevices = len(otherMedians)
	if in.Value != nil && len(otherMedians) >= MinCompareDevices {
		beaten := 0
		for _, x := range otherMedians {
			if (!in.LowerIsBetter && x < *in.Value) || (in.LowerIsBetter && x > *in.Value) {
				beaten++
			}
		}
		p := float64(beaten) / float64(len(otherMedians)) * 100
		res.Percentile = &p
	}
	res.Groups = groups(scoped, in.Metric)
	res.MonthMax, res.MonthMaxN = monthBest(scoped, in)
	return res
}

func groups(scoped []store.StatRow, m Metric) []Group {
	var out []Group
	add := func(key string, rows []store.StatRow) {
		medians := DeviceMedians(rows, m)
		if len(medians) < MinCompareDevices {
			return
		}
		sessions := 0
		for _, r := range rows {
			if m.Value(r) != nil {
				sessions++
			}
		}
		out = append(out, Group{Key: key, Median: stats.QuantileR7(0.5, sortedValues(medians)), NDevices: len(medians), NSessions: sessions})
	}
	add("starlink_median", scoped)
	for _, ch := range []string{"starlink", "viettel", "fpt"} {
		add("purchase_"+ch, filter(scoped, func(r store.StatRow) bool { return r.PurchaseChannel != nil && *r.PurchaseChannel == ch }))
	}
	return out
}

func monthBest(scoped []store.StatRow, in CompareInput) (*float64, int) {
	month := in.Now.In(in.Location).Format("2006-01")
	var best *float64
	n := 0
	for _, r := range scoped {
		v := in.Metric.Value(r)
		if v == nil || r.CreatedAt.In(in.Location).Format("2006-01") != month {
			continue
		}
		n++
		if best == nil || (!in.LowerIsBetter && *v > *best) || (in.LowerIsBetter && *v < *best) {
			val := *v
			best = &val
		}
	}
	return best, n
}

func filter(rows []store.StatRow, keep func(store.StatRow) bool) []store.StatRow {
	var out []store.StatRow
	for _, r := range rows {
		if keep(r) {
			out = append(out, r)
		}
	}
	return out
}
