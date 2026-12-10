package api

import (
	"reflect"
	"testing"

	"github.com/statelite/statelite/server/internal/store"
)

func TestRefTargetsListsOtherEnabledNodesThenFixed(t *testing.T) {
	nodes := []store.Node{
		{ID: "hn1", PublicHost: "hn1.example:8443", Enabled: true},
		{ID: "off", PublicHost: "off.example:8443", Enabled: false},
		{ID: "sg1", PublicHost: "sg1.example:8443", Enabled: true},
		{ID: "tk1", PublicHost: "tk1.example", Enabled: true},
	}
	got := refTargets("sg1", nodes, []RefTarget{{ID: "anchor", Addr: "192.0.2.1:443"}})
	want := []RefTarget{{ID: "hn1", Addr: "hn1.example:8443"}, {ID: "tk1", Addr: "tk1.example:443"}, {ID: "anchor", Addr: "192.0.2.1:443"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v", got)
	}
	if got := refTargets("sg1", nodes[2:3], nil); got == nil || len(got) != 0 {
		t.Fatalf("want empty list, got %#v", got)
	}
}
