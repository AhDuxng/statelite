package stats

import (
	"math"
	"slices"
	"sort"

	"gonum.org/v1/gonum/floats"
	"gonum.org/v1/gonum/stat"
	"gonum.org/v1/gonum/stat/distuv"
)

const (
	medianConfidence = 0.95
	maxHistogramBins = 50
	maxCDFPoints     = 300
	histogramTail    = 0.99
	weightTolerance  = 1e-9
	// minBoxValues is the smallest sample worth a box (Krzywinski and Altman, Nature Methods 11, 119, 2014).
	minBoxValues = 5
)

// Sample holds sorted values. Weights is nil when every value counts the same.
type Sample struct {
	Values  []float64
	Weights []float64
}

// NewSample pools the groups so that each group weighs the same, however many values it has.
func NewSample(groups [][]float64) Sample {
	type weighted struct{ value, weight float64 }
	var pool []weighted
	for _, g := range groups {
		for _, v := range g {
			pool = append(pool, weighted{v, 1 / float64(len(g))})
		}
	}
	sort.Slice(pool, func(i, j int) bool { return pool[i].value < pool[j].value })
	s := Sample{Values: make([]float64, len(pool)), Weights: make([]float64, len(pool))}
	for i, p := range pool {
		s.Values[i], s.Weights[i] = p.value, p.weight
	}
	if len(groups) < 2 {
		s.Weights = nil
	}
	return s
}

// Quantile is R-7 for equal weights, like every other median on the site. A weighted sample uses Hyndman-Fan type 2,
// the inverse of the empirical distribution (the curve the CDF chart draws) with the mean of both neighbours where the
// curve is flat at p. The mean matters with few devices: two devices far apart meet exactly at 50%.
func (s Sample) Quantile(p float64) float64 {
	if s.Weights == nil {
		return QuantileR7(p, s.Values)
	}
	total := s.total()
	sum := 0.0
	for i, w := range s.Weights {
		sum += w
		if last := i == len(s.Values)-1; last || sum > p*total+weightTolerance {
			return s.Values[i]
		}
		if sum >= p*total-weightTolerance {
			return (s.Values[i] + s.Values[i+1]) / 2
		}
	}
	return math.NaN()
}

func (s Sample) total() float64 {
	if s.Weights == nil {
		return float64(len(s.Values))
	}
	return floats.Sum(s.Weights)
}

type CDFPoint struct {
	Value float64 `json:"value"`
	Share float64 `json:"share"`
}

// CDF is the empirical distribution in percent, one point per distinct value, thinned when there are more than a chart can show.
func (s Sample) CDF() []CDFPoint {
	total, sum, next := s.total(), 0.0, 0.0
	step := 0.0
	if len(s.Values) > maxCDFPoints {
		step = 100.0 / maxCDFPoints
	}
	out := []CDFPoint{}
	for i, v := range s.Values {
		if s.Weights == nil {
			sum++
		} else {
			sum += s.Weights[i]
		}
		last := i == len(s.Values)-1
		if !last && s.Values[i+1] == v {
			continue
		}
		share := math.Min(100, sum/total*100)
		if last {
			share = 100
		}
		if share < next && !last {
			continue
		}
		out = append(out, CDFPoint{v, share})
		next = share + step
	}
	return out
}

// Histogram counts values between edges. With OpenEnded the last bin also holds everything beyond its upper edge.
type Histogram struct {
	Edges     []float64
	Shares    []float64
	Counts    []int
	OpenEnded bool
}

// Histogram picks the bin width like numpy's "auto" (the smaller of Sturges and Freedman-Diaconis), then rounds it to
// 1, 2 or 5 times a power of ten so the edges are readable, as d3-array does for its ticks. A few extreme values would
// stretch the axis until every other value shares one bin, so the slowest 1% is then gathered in the last bin.
func (s Sample) Histogram() Histogram {
	n := len(s.Values)
	if n == 0 {
		return Histogram{}
	}
	lo, hi := s.Values[0], s.Values[n-1]
	step := niceStep(s.binWidth(hi - lo))
	first, last := math.Floor(lo/step), math.Ceil(hi/step)
	if last-first > maxHistogramBins {
		last = math.Ceil(s.Quantile(histogramTail) / step)
	}
	for last-first > maxHistogramBins {
		step = niceStep(step * 2)
		first, last = math.Floor(lo/step), math.Ceil(s.Quantile(histogramTail)/step)
	}
	if last == first {
		last++
	}
	edges := make([]float64, int(last-first)+1)
	for i := range edges {
		edges[i] = (first + float64(i)) * step
	}
	end := edges[len(edges)-1]
	dividers := slices.Clone(edges)
	dividers[0] = math.Min(dividers[0], lo)
	dividers[len(dividers)-1] = math.Nextafter(math.Max(end, hi), math.Inf(1))
	shares := stat.Histogram(nil, dividers, s.Values, s.Weights)
	floats.Scale(100/s.total(), shares)
	counts := make([]int, len(shares))
	for i, c := range stat.Histogram(nil, dividers, s.Values, nil) {
		counts[i] = int(c)
	}
	return Histogram{Edges: edges, Shares: shares, Counts: counts, OpenEnded: hi > end}
}

func (s Sample) binWidth(span float64) float64 {
	if span <= 0 {
		return 1
	}
	n := float64(len(s.Values))
	sturges := span / (math.Log2(n) + 1)
	if fd := 2 * (s.Quantile(0.75) - s.Quantile(0.25)) / math.Cbrt(n); fd > 0 {
		return math.Min(sturges, fd)
	}
	return sturges
}

func niceStep(raw float64) float64 {
	power := math.Pow(10, math.Floor(math.Log10(raw)))
	switch ratio := raw / power; {
	case ratio >= math.Sqrt(50):
		return 10 * power
	case ratio >= math.Sqrt(10):
		return 5 * power
	case ratio >= math.Sqrt2:
		return 2 * power
	}
	return power
}

// MedianInterval is the distribution-free confidence interval of the median between two order statistics (David and
// Nagaraja, Order Statistics, section 7.1). It needs equal weights; ok is false when no pair reaches 95%, which is
// always the case below 6 values.
func (s Sample) MedianInterval() (interval Interval, ok bool) {
	n := len(s.Values)
	if s.Weights != nil || n == 0 {
		return Interval{}, false
	}
	below := distuv.Binomial{N: float64(n), P: 0.5}
	rank := 0
	for 2*below.CDF(float64(rank)) <= 1-medianConfidence {
		rank++
	}
	if rank == 0 {
		return Interval{}, false
	}
	return Interval{Lo: s.Values[rank-1], Hi: s.Values[n-rank]}, true
}

type Box struct {
	Q1       float64   `json:"q1"`
	Median   float64   `json:"median"`
	Q3       float64   `json:"q3"`
	Low      float64   `json:"low"`
	High     float64   `json:"high"`
	Outliers []float64 `json:"outliers"`
	Values   []float64 `json:"values"`
}

// Box is Tukey's box plot: the whiskers end at the furthest value within 1.5 interquartile ranges of the box.
// Values holds the sample itself when it is too small for a box.
func (s Sample) Box() Box {
	b := Box{Q1: s.Quantile(0.25), Median: s.Quantile(0.5), Q3: s.Quantile(0.75), Outliers: []float64{}, Values: []float64{}}
	if len(s.Values) < minBoxValues {
		b.Values = s.Values
	}
	reach := 1.5 * (b.Q3 - b.Q1)
	b.Low, b.High = b.Q1, b.Q3
	for _, v := range s.Values {
		if v < b.Q1-reach || v > b.Q3+reach {
			b.Outliers = append(b.Outliers, v)
			continue
		}
		b.Low, b.High = math.Min(b.Low, v), math.Max(b.High, v)
	}
	return b
}
