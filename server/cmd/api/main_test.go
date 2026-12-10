package main

import "testing"

func TestParseRefTargets(t *testing.T) {
	got, err := parseRefTargets(" anchor=192.0.2.1:443 , ,hn=hn.example:8443")
	if err != nil || len(got) != 2 || got[0].ID != "anchor" || got[1].Addr != "hn.example:8443" {
		t.Fatalf("got %+v, %v", got, err)
	}
	for _, bad := range []string{"noequals", "=x:1", "a=nohostport"} {
		if _, err := parseRefTargets(bad); err == nil {
			t.Fatalf("%q: want error", bad)
		}
	}
}
