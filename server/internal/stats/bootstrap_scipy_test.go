package stats

import (
	"encoding/json"
	"os"
	"testing"
)

// testdata/bootstrap_scipy.json comes from tools/verify/bootstrap_reference.py (docs/05 §8.4).
func TestBootstrapMatchesScipy(t *testing.T) {
	raw, err := os.ReadFile("testdata/bootstrap_scipy.json")
	if err != nil {
		t.Fatal(err)
	}
	var ref struct {
		Cases []struct {
			Name   string     `json:"name"`
			Values []float64  `json:"values"`
			LoBand [2]float64 `json:"loBand"`
			HiBand [2]float64 `json:"hiBand"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &ref); err != nil {
		t.Fatal(err)
	}
	for _, c := range ref.Cases {
		for seed := uint64(1); seed <= 3; seed++ {
			ci := BootstrapMedianCI(c.Values, 2000, seed)
			if ci.Lo < c.LoBand[0]-1e-9 || ci.Lo > c.LoBand[1]+1e-9 || ci.Hi < c.HiBand[0]-1e-9 || ci.Hi > c.HiBand[1]+1e-9 {
				t.Errorf("%s seed %d: [%v, %v], scipy bands lo %v hi %v", c.Name, seed, ci.Lo, ci.Hi, c.LoBand, c.HiBand)
			}
		}
	}
}
