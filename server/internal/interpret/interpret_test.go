package interpret

import "testing"

func f(v float64) *float64 { return &v }

func TestProvisionalNeverRated(t *testing.T) {
	src := "https://example.org/spec"
	th := &Thresholds{Needs: map[string]Need{
		"stream4k":  {Provisional: true, Source: &src, MinDlMbps: f(25)},
		"videoCall": {Provisional: false, Source: &src, MinDlMbps: f(4), MinUlMbps: f(4)},
	}}
	got := map[string]string{}
	for _, r := range th.Evaluate(Measured{DlMbps: f(100), UlMbps: f(2)}) {
		got[r.Key] = r.Rating
	}
	if got["stream4k"] != "unknown" || got["videoCall"] != "poor" || got["gaming"] != "unknown" {
		t.Fatalf("%v", got)
	}
}
