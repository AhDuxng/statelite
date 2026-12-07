package stats

import (
	"math"
	"math/rand/v2"
	"slices"

	"gonum.org/v1/gonum/stat"
)

// QuantileR7 is Hyndman–Fan type 7 (numpy.percentile default). gonum v0.17 has no
// stat.Linear yet and stat.LinInterp is type 4, so it is implemented here (docs/05 §8.4).
func QuantileR7(p float64, sorted []float64) float64 {
	n := len(sorted)
	if n == 0 {
		return math.NaN()
	}
	if n == 1 {
		return sorted[0]
	}
	h := float64(n-1) * p
	lo := math.Floor(h)
	i := int(lo)
	if i >= n-1 {
		return sorted[n-1]
	}
	return sorted[i] + (h-lo)*(sorted[i+1]-sorted[i])
}

func Quantile(p float64, values []float64) float64 {
	sorted := slices.Clone(values)
	slices.Sort(sorted)
	return QuantileR7(p, sorted)
}

func Median(values []float64) float64 {
	return Quantile(0.5, values)
}

func Mean(values []float64) float64 {
	if len(values) == 0 {
		return math.NaN()
	}
	return stat.Mean(values, nil)
}

func Min(values []float64) float64 {
	if len(values) == 0 {
		return math.NaN()
	}
	return slices.Min(values)
}

type Interval struct {
	Lo float64
	Hi float64
}

func BootstrapMedianCI(values []float64, resamples int, seed uint64) Interval {
	n := len(values)
	if n == 0 {
		return Interval{math.NaN(), math.NaN()}
	}
	rng := rand.New(rand.NewPCG(seed, seed^0x9e3779b97f4a7c15))
	medians := make([]float64, resamples)
	sample := make([]float64, n)
	for b := range resamples {
		for i := range sample {
			sample[i] = values[rng.IntN(n)]
		}
		slices.Sort(sample)
		medians[b] = QuantileR7(0.5, sample)
	}
	slices.Sort(medians)
	return Interval{Lo: QuantileR7(0.025, medians), Hi: QuantileR7(0.975, medians)}
}
