package compute

import "github.com/statelite/statelite/server/internal/protocol"

type limitShares struct {
	networkPct  float64
	receiverPct float64
	senderPct   float64
}

func busyUs(r protocol.TCPRecord) float64 { return float64(r.BusyUs) }

func rwndLimitedUs(r protocol.TCPRecord) float64 { return float64(r.RwndLimitedUs) }

func sndbufLimitedUs(r protocol.TCPRecord) float64 { return float64(r.SndbufLimitedUs) }

// downloadLimits splits the time the download connections were open by what held the sender back. The kernel keeps
// three exclusive chronographs per socket and reports tcpi_busy_time as their total (net/ipv4/tcp.c,
// tcp_get_info_chrono_stats), so busy - rwnd - sndbuf is the time limited by the path alone and elapsed - busy is
// the time the node had nothing queued. Treating tcpi_busy_time as a fourth exclusive counter would count the
// receiver and send-buffer time twice.
func downloadLimits(idx *index, w window) *limitShares {
	var elapsed, busy, rwnd, sndbuf float64
	for _, c := range idx.conns("dl") {
		s := idx.samples[c]
		if len(s) == 0 {
			continue
		}
		from, to := max(w.start, s[0].T), min(w.end, s[len(s)-1].T)
		if to <= from {
			continue
		}
		elapsed += float64(to - from)
		busy += counterAt(s, to, busyUs) - counterAt(s, from, busyUs)
		rwnd += counterAt(s, to, rwndLimitedUs) - counterAt(s, from, rwndLimitedUs)
		sndbuf += counterAt(s, to, sndbufLimitedUs) - counterAt(s, from, sndbufLimitedUs)
	}
	if elapsed <= 0 || busy <= 0 {
		return nil
	}
	network := max(busy-rwnd-sndbuf, 0)
	sender := sndbuf + max(elapsed-busy, 0)
	total := network + rwnd + sender
	return &limitShares{networkPct: network / total * 100, receiverPct: rwnd / total * 100, senderPct: sender / total * 100}
}
