package stats

import (
	"math"
	"testing"
)

func near(a, b float64) bool { return math.Abs(a-b) < 1e-9 }

func TestQuantileMatchesNumpy(t *testing.T) {
	x := []float64{7, 1, 3, 9, 4, 12, 5}
	cases := map[float64]float64{
		0:     1,
		0.1:   2.2,
		0.25:  3.5,
		0.5:   5,
		0.9:   10.2,
		0.95:  11.1,
		0.999: 11.982,
		1:     12,
	}
	for p, want := range cases {
		if got := Quantile(p, x); !near(got, want) {
			t.Errorf("Quantile(%v)=%v want %v", p, got, want)
		}
	}
	if got := Median([]float64{1, 2, 3, 4}); !near(got, 2.5) {
		t.Errorf("median even=%v", got)
	}
	if !math.IsNaN(Median(nil)) {
		t.Error("empty must be NaN")
	}
}

func TestBootstrapDeterministic(t *testing.T) {
	x := []float64{10, 12, 15, 20, 22, 25, 30, 31, 40, 55}
	a := BootstrapMedianCI(x, 2000, 42)
	b := BootstrapMedianCI(x, 2000, 42)
	if a != b {
		t.Fatalf("not deterministic: %v %v", a, b)
	}
	if a.Lo > Median(x) || a.Hi < Median(x) || a.Lo < 10 || a.Hi > 55 {
		t.Fatalf("interval implausible: %v", a)
	}
}
