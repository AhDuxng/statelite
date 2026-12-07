package netclass

import (
	"net/netip"
	"os"
	"testing"

	"github.com/statelite/statelite/server/internal/geofeed"
)

func loadTable(t *testing.T, allow string) *Table {
	t.Helper()
	feed, err := os.Open("../../testdata/geofeed/feed.csv")
	if err != nil {
		t.Fatal(err)
	}
	defer feed.Close()
	pops, err := os.Open("../../testdata/geofeed/pops.csv")
	if err != nil {
		t.Fatal(err)
	}
	defer pops.Close()
	entries, err := geofeed.Parse(feed, pops)
	if err != nil {
		t.Fatal(err)
	}
	prefixes := make([]Prefix, len(entries))
	for i, e := range entries {
		prefixes[i] = Prefix{Prefix: e.Prefix, Country: e.Country, Region: e.Region, City: e.City, Pop: e.Pop}
	}
	allowlist, err := ParseAllowlist(allow)
	if err != nil {
		t.Fatal(err)
	}
	return NewTable(1, prefixes, allowlist)
}

func TestClassify(t *testing.T) {
	table := loadTable(t, "203.0.113.0/24, 127.0.0.1")
	cases := []struct {
		ip    string
		label string
		ok    bool
		pop   string
	}{
		{"150.228.160.77", "starlink_vn", true, "sgnnvnm1"},
		{"2406:2d40:6c00::1", "starlink_vn", true, "sgnnvnm1"},
		{"65.181.4.9", "starlink_roaming", true, "tkyojpn1"},
		{"9.161.178.3", "starlink_roaming", true, ""},
		{"203.0.113.7", "test", true, ""},
		{"127.0.0.1", "test", true, ""},
		{"8.8.8.8", "", false, ""},
	}
	for _, c := range cases {
		res, ok := table.Classify(netip.MustParseAddr(c.ip))
		if ok != c.ok || res.NetLabel != c.label {
			t.Errorf("%s: got %q %v want %q %v", c.ip, res.NetLabel, ok, c.label, c.ok)
		}
		if c.pop != "" && (res.Prefix == nil || res.Prefix.Pop != c.pop) {
			t.Errorf("%s: pop %+v", c.ip, res.Prefix)
		}
	}
}

func TestPrefixAndMask(t *testing.T) {
	if got := ClientPrefix(netip.MustParseAddr("150.228.160.77")); got != "150.228.160.77/32" {
		t.Error(got)
	}
	if got := ClientPrefix(netip.MustParseAddr("2406:2d40:6c00:1:2:3:4:5")); got != "2406:2d40:6c00:1::/64" {
		t.Error(got)
	}
	if got := MaskIP(netip.MustParseAddr("150.228.160.77")); got != "150.228.x.x" {
		t.Error(got)
	}
	if got := MaskIP(netip.MustParseAddr("2406:2d40:6c00:1::5")); got != "2406:2d40:6c00::/48" {
		t.Error(got)
	}
}
