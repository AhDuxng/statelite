package aggregate

import (
	"testing"
	"time"

	"github.com/statelite/statelite/server/internal/store"
)

func sp(s string) *string   { return &s }
func fp(v float64) *float64 { return &v }

func rows(now time.Time) []store.StatRow {
	var out []store.StatRow
	add := func(device string, province string, dl float64, channel string) {
		out = append(out, store.StatRow{DeviceID: device, NetLabel: "starlink_vn", ProvinceCode: sp(province), CountryCode: sp("VN"), GeofeedCountry: sp("VN"),
			NodeID: "hn1", PurchaseChannel: sp(channel), CreatedAt: now.Add(-24 * time.Hour), DlMbps: fp(dl)})
	}
	for i, dl := range []float64{100, 120, 140, 160, 180, 200} {
		add(string(rune('a'+i)), "01", dl, "starlink")
	}
	add("a", "01", 300, "starlink")
	add("z", "79", 50, "fpt")
	out = append(out, store.StatRow{DeviceID: "x", NetLabel: "starlink_vn", ProvinceCode: sp("01"), CountryCode: sp("LA"), GeofeedCountry: sp("VN"), NodeID: "hn1", CreatedAt: now, DlMbps: fp(9999)})
	out = append(out, store.StatRow{DeviceID: "y", NetLabel: "starlink_vn", GeofeedCountry: sp("VN"), NodeID: "hn1", CreatedAt: now, DlMbps: fp(70)})
	out = append(out, store.StatRow{DeviceID: "w", NetLabel: "starlink_roaming", GeofeedCountry: sp("PH"), NodeID: "hn1", CreatedAt: now, DlMbps: fp(60)})
	return out
}

func TestComputePerDeviceMedian(t *testing.T) {
	now := time.Date(2026, 12, 5, 0, 0, 0, 0, time.UTC)
	aggs := Compute(rows(now), now)
	var hn, hcm, vn *store.Aggregate
	for i := range aggs {
		a := &aggs[i]
		if a.WindowDays != 30 || a.Metric != "dl_mbps" {
			continue
		}
		switch a.Code {
		case "01":
			hn = a
		case "79":
			hcm = a
		case "VN":
			vn = a
		}
	}
	if hn == nil || hn.NDevices != 6 || hn.NSessions != 7 || hn.P50 == nil {
		t.Fatalf("hn %+v", hn)
	}
	if *hn.P50 != 170 {
		t.Fatalf("device a must be median(100,300)=200; p50 of {120,140,160,180,200,200} must be 170, got %v", *hn.P50)
	}
	if hcm == nil || hcm.NDevices != 1 || hcm.P50 == nil || *hcm.P50 != 50 || *hcm.CI95Lo != 50 || *hcm.CI95Hi != 50 {
		t.Fatalf("a single device must publish its own median: %+v", hcm)
	}
	if vn == nil || vn.NDevices != 8 {
		t.Fatalf("vn %+v (a starlink_vn row without location counts for VN; the mismatched-country row does not)", vn)
	}
	for _, a := range aggs {
		if a.Code == "PH" {
			t.Fatalf("a foreign row without location must not create a country aggregate: %+v", a)
		}
	}
	again := Compute(rows(now), now)
	for i := range aggs {
		if aggs[i].CI95Lo != nil && *aggs[i].CI95Lo != *again[i].CI95Lo {
			t.Fatal("bootstrap not reproducible")
		}
	}
}

func TestCompare(t *testing.T) {
	now := time.Date(2026, 12, 5, 0, 0, 0, 0, time.UTC)
	m, _ := MetricByName("dl_mbps")
	res := Compare(rows(now), CompareInput{DeviceID: "f", ProvinceCode: sp("01"), Scope: "province", Metric: m, Value: fp(170), Now: now, Location: time.UTC})
	if res.ScopeUsed != "province" || res.NDevices != 5 || res.Percentile == nil || *res.Percentile != 60 {
		t.Fatalf("compare %+v pct=%v", res, res.Percentile)
	}
	if len(res.Groups) != 2 || res.Groups[0].Key != "starlink_median" {
		t.Fatalf("groups %+v", res.Groups)
	}
	if res.MonthMax == nil || *res.MonthMax != 300 {
		t.Fatalf("month max %v", res.MonthMax)
	}
	small := Compare(rows(now), CompareInput{DeviceID: "z", ProvinceCode: sp("79"), Scope: "province", Metric: m, Value: fp(50), Now: now, Location: time.UTC})
	if small.ScopeUsed != "vn" {
		t.Fatalf("expected fallback to vn, got %s", small.ScopeUsed)
	}
}
