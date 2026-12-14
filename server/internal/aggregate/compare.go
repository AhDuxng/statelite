package aggregate

import (
	"time"

	"github.com/statelite/statelite/server/internal/stats"
	"github.com/statelite/statelite/server/internal/store"
)

type CompareInput struct {
	DeviceID       string
	NetLabel       string
	ProvinceCode   *string
	CountryCode    *string
	GeofeedCountry *string
	Scope          string
	Metric         Metric
	LowerIsBetter  bool
	Value          *float64
	Now            time.Time
	Location       *time.Location
}

type Group struct {
	Key       string
	Median    float64
	NDevices  int
	NSessions int
}

type CompareResult struct {
	ScopeUsed   string
	CountryCode string
	Percentile  *float64
	NDevices    int
	Groups      []Group
	MonthMax    *float64
	MonthMaxN   int
}

const CompareWindowDays = 30

// CompareSince is the oldest session Compare reads: the start of the 30-day window or of the calendar month, whichever is earlier.
func CompareSince(now time.Time, loc *time.Location) time.Time {
	start, _ := monthBounds(now, loc)
	if w := now.AddDate(0, 0, -CompareWindowDays); w.Before(start) {
		return w
	}
	return start
}

func monthBounds(t time.Time, loc *time.Location) (time.Time, time.Time) {
	local := t.In(loc)
	start := time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, loc)
	return start, start.AddDate(0, 1, 0)
}

// homeCountry is the country a session is compared within (F42d). A session located or connected abroad is never
// compared with Vietnam; when its location and geofeed countries differ there is no comparable set.
func homeCountry(in CompareInput) (string, bool) {
	switch {
	case in.CountryCode != nil:
		if in.GeofeedCountry != nil && *in.GeofeedCountry != *in.CountryCode {
			return "", false
		}
		return *in.CountryCode, true
	case in.NetLabel == "starlink_roaming":
		if in.GeofeedCountry == nil {
			return "", false
		}
		return *in.GeofeedCountry, true
	}
	return CountryVN, true
}

func Compare(rows []store.StatRow, in CompareInput) CompareResult {
	country, ok := homeCountry(in)
	if !ok {
		return CompareResult{ScopeUsed: "country"}
	}
	inScope := func(r store.StatRow, scope string) bool {
		for _, c := range scopeCodes(r) {
			if c == scope {
				return true
			}
		}
		return false
	}
	since := in.Now.AddDate(0, 0, -CompareWindowDays)
	window := func(scope string) ([]store.StatRow, []store.StatRow) {
		scoped := filter(rows, func(r store.StatRow) bool { return !r.CreatedAt.Before(since) && inScope(r, scope) })
		return scoped, filter(scoped, func(r store.StatRow) bool { return r.DeviceID != in.DeviceID })
	}
	scope, scopeUsed := country, "country"
	if country == CountryVN {
		scope, scopeUsed = CountryVN, "vn"
		if in.Scope == "province" && in.ProvinceCode != nil {
			scope, scopeUsed = *in.ProvinceCode, "province"
		}
	}
	scoped, others := window(scope)
	if scopeUsed == "province" && len(DeviceMedians(others, in.Metric)) < MinCompareDevices {
		scope, scopeUsed = CountryVN, "vn"
		scoped, others = window(scope)
	}
	res := CompareResult{ScopeUsed: scopeUsed, CountryCode: country}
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
	monthStart, monthEnd := monthBounds(in.Now, in.Location)
	month := filter(rows, func(r store.StatRow) bool {
		return !r.CreatedAt.Before(monthStart) && r.CreatedAt.Before(monthEnd) && inScope(r, scope)
	})
	res.MonthMax, res.MonthMaxN = monthBest(month, in)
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

func monthBest(month []store.StatRow, in CompareInput) (*float64, int) {
	var best *float64
	n := 0
	for _, r := range month {
		v := in.Metric.Value(r)
		if v == nil {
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
