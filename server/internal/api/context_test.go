package api

import "testing"

func TestValidContext(t *testing.T) {
	s := func(v string) *string { return &v }
	f := func(v float64) *float64 { return &v }
	cases := []struct {
		name string
		req  contextRequest
		want bool
	}{
		{"connection only", contextRequest{ConnectionType: s("wifi")}, true},
		{"gps point", contextRequest{Lat: f(21.03), Lon: f(105.85), AccuracyM: f(12), LocSource: s("gps")}, true},
		{"pin point", contextRequest{Lat: f(21.03), Lon: f(105.85), LocSource: s("pin")}, true},
		{"province", contextRequest{ProvinceCode: s("01"), LocSource: s("province")}, true},
		{"point without source", contextRequest{Lat: f(21.03), Lon: f(105.85)}, false},
		{"half a point", contextRequest{Lat: f(21.03), LocSource: s("gps")}, false},
		{"latitude out of range", contextRequest{Lat: f(91), Lon: f(105.85), LocSource: s("gps")}, false},
		{"province without code", contextRequest{LocSource: s("province")}, false},
		{"code without province source", contextRequest{ProvinceCode: s("01"), LocSource: s("pin"), Lat: f(21.03), Lon: f(105.85)}, false},
		{"province with a point", contextRequest{ProvinceCode: s("01"), LocSource: s("province"), Lat: f(21.03), Lon: f(105.85)}, false},
		{"unknown source", contextRequest{Lat: f(21.03), Lon: f(105.85), LocSource: s("ip")}, false},
	}
	for _, c := range cases {
		if got := validContext(c.req); got != c.want {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
}
