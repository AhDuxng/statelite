package node

import (
	"context"
	"net"
	"time"

	"github.com/statelite/statelite/server/internal/stats"
)

type RefTarget struct {
	ID   string `json:"id"`
	Addr string `json:"addr"`
}

type RefResult struct {
	Target      string    `json:"target"`
	At          time.Time `json:"at"`
	Sent        int       `json:"sent"`
	Received    int       `json:"received"`
	RttMinMs    *float64  `json:"rttMinMs"`
	RttMedianMs *float64  `json:"rttMedianMs"`
}

type RefProbeConfig struct {
	Count   int
	Gap     time.Duration
	Timeout time.Duration
}

// DefaultRefProbe times TCP handshakes (RFC 2681 round-trip delay with Type-P = TCP SYN). The timeout stays
// below the 1 s initial SYN retransmission timeout of RFC 6298, so a lost SYN or SYN-ACK counts as one round-trip
// loss (RFC 6673, Tmax = Timeout) instead of a slow sample.
var DefaultRefProbe = RefProbeConfig{Count: 5, Gap: 200 * time.Millisecond, Timeout: 900 * time.Millisecond}

type dialFunc func(ctx context.Context, addr string) error

func tcpDial(ctx context.Context, addr string) error {
	var d net.Dialer
	conn, err := d.DialContext(ctx, "tcp", addr)
	if err != nil {
		return err
	}
	return conn.Close()
}

func ProbeRef(ctx context.Context, target RefTarget, cfg RefProbeConfig, dial dialFunc) RefResult {
	result := RefResult{Target: target.ID, At: time.Now().UTC()}
	var rtts []float64
	for i := 0; i < cfg.Count; i++ {
		if i > 0 {
			select {
			case <-ctx.Done():
				return result
			case <-time.After(cfg.Gap):
			}
		}
		result.Sent++
		dialCtx, cancel := context.WithTimeout(ctx, cfg.Timeout)
		start := time.Now()
		err := dial(dialCtx, target.Addr)
		elapsed := time.Since(start)
		cancel()
		if err == nil && elapsed <= cfg.Timeout {
			result.Received++
			rtts = append(rtts, float64(elapsed.Microseconds())/1000)
		}
	}
	if len(rtts) > 0 {
		minMs, medianMs := stats.Min(rtts), stats.Median(rtts)
		result.RttMinMs, result.RttMedianMs = &minMs, &medianMs
	}
	return result
}

func ProbeRefs(ctx context.Context, targets []RefTarget, cfg RefProbeConfig, dial dialFunc) []RefResult {
	out := make([]RefResult, 0, len(targets))
	for _, t := range targets {
		if ctx.Err() != nil {
			break
		}
		out = append(out, ProbeRef(ctx, t, cfg, dial))
	}
	return out
}
