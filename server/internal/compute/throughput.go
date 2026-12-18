package compute

import (
	"math"
	"sort"

	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/stats"
)

type index struct {
	roles   map[int]string
	samples map[int][]protocol.TCPRecord
}

func newIndex(sp *protocol.Spool) *index {
	idx := &index{roles: map[int]string{}, samples: map[int][]protocol.TCPRecord{}}
	for _, c := range sp.Conns {
		idx.roles[c.C] = c.Role
	}
	for _, s := range sp.TCP {
		idx.samples[s.C] = append(idx.samples[s.C], s)
	}
	for c := range idx.samples {
		list := idx.samples[c]
		sort.SliceStable(list, func(i, j int) bool { return list[i].T < list[j].T })
	}
	return idx
}

func (idx *index) countRole(role string) int {
	n := 0
	for _, r := range idx.roles {
		if r == role {
			n++
		}
	}
	return n
}

func (idx *index) conns(role string) []int {
	var out []int
	for c, r := range idx.roles {
		if r == role {
			out = append(out, c)
		}
	}
	sort.Ints(out)
	return out
}

type counter func(protocol.TCPRecord) float64

func bytesAcked(s protocol.TCPRecord) float64 { return float64(s.BytesAcked) }

func bytesReceived(s protocol.TCPRecord) float64 { return float64(s.BytesReceived) }

// counterAt interpolates a cumulative counter linearly between the two samples around t, so a
// window edge that falls between samples does not move a whole sample step into the window.
func counterAt(samples []protocol.TCPRecord, t int64, f counter) float64 {
	if len(samples) == 0 {
		return 0
	}
	i := sort.Search(len(samples), func(i int) bool { return samples[i].T > t })
	if i == 0 {
		return f(samples[0])
	}
	if i == len(samples) {
		return f(samples[i-1])
	}
	a, b := samples[i-1], samples[i]
	if b.T <= a.T {
		return f(b)
	}
	return f(a) + (f(b)-f(a))*float64(t-a.T)/float64(b.T-a.T)
}

func bytesBetween(idx *index, role string, from, to int64, f counter) float64 {
	total := 0.0
	for _, c := range idx.conns(role) {
		s := idx.samples[c]
		total += counterAt(s, to, f) - counterAt(s, from, f)
	}
	return total
}

func mbps(bytes float64, seconds float64) float64 {
	if seconds <= 0 {
		return math.NaN()
	}
	return bytes * 8 / seconds / 1e6
}

func throughput(idx *index, role string, w window, skipUs int64, f counter) (mean, steady, p10, p90 *float64) {
	mean = finite(mbps(bytesBetween(idx, role, w.start, w.end, f), w.duration()))
	steadyStart := w.start + skipUs
	if steadyStart >= w.end {
		return mean, nil, nil, nil
	}
	steady = finite(mbps(bytesBetween(idx, role, steadyStart, w.end, f), float64(w.end-steadyStart)/1e6))
	var cells []float64
	for t := steadyStart; t+seriesCellUs <= w.end; t += seriesCellUs {
		cells = append(cells, mbps(bytesBetween(idx, role, t, t+seriesCellUs, f), seriesCellUs/1e6))
	}
	if len(cells) > 0 {
		p10 = finite(stats.Quantile(0.10, cells))
		p90 = finite(stats.Quantile(0.90, cells))
	}
	return mean, steady, p10, p90
}

// tcpEfficiency follows RFC 6349 §4.2; tcpi_bytes_sent already includes retransmitted bytes,
// matching the RFC's "Transmitted Bytes". No approximation when the kernel lacks the counters.
func tcpEfficiency(idx *index, w window) *float64 {
	var sent, retrans float64
	for _, c := range idx.conns("dl") {
		s := idx.samples[c]
		if len(s) == 0 || s[0].BytesSent == nil || s[0].BytesRetrans == nil {
			return nil
		}
		sent += counterAt(s, w.end, func(r protocol.TCPRecord) float64 { return float64(*r.BytesSent) }) -
			counterAt(s, w.start, func(r protocol.TCPRecord) float64 { return float64(*r.BytesSent) })
		retrans += counterAt(s, w.end, func(r protocol.TCPRecord) float64 { return float64(*r.BytesRetrans) }) -
			counterAt(s, w.start, func(r protocol.TCPRecord) float64 { return float64(*r.BytesRetrans) })
	}
	if sent <= 0 {
		return nil
	}
	return finite((sent - retrans) / sent * 100)
}

func dataUsedMb(idx *index, httpRecords []protocol.HTTPRecord) float64 {
	total := 0.0
	for c, list := range idx.samples {
		if len(list) == 0 || idx.roles[c] == "" {
			continue
		}
		total += float64(list[len(list)-1].AppBytes)
	}
	for _, h := range httpRecords {
		total += float64(h.Bytes)
	}
	return total / 1e6
}
