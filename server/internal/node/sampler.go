package node

import (
	"time"

	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/tcpinfo"
)

const liveWindowTicks = 5

func (s *Session) sampleConn(dc *dataConn, t int64) (protocol.TCPRecord, bool) {
	info, err := tcpinfo.Read(dc.tcp)
	if err != nil {
		return protocol.TCPRecord{}, false
	}
	rec := protocol.TCPRecord{
		Type: "tcp", C: dc.id, T: t, AppBytes: dc.appBytes.Load(),
		BytesAcked: info.BytesAcked, BytesReceived: info.BytesReceived,
		SegsOut: info.SegsOut, TotalRetrans: info.TotalRetrans,
		RttUs: info.RttUs, RttvarUs: info.RttvarUs, MinRttUs: info.MinRttUs, SndCwnd: info.SndCwnd,
		DeliveryRate: info.DeliveryRate, BusyUs: info.BusyUs,
		RwndLimitedUs: info.RwndLimitedUs, SndbufLimitedUs: info.SndbufLimitedUs,
	}
	if info.HasBytesSent {
		sent, retrans := info.BytesSent, info.BytesRetrans
		rec.BytesSent, rec.BytesRetrans = &sent, &retrans
	}
	if dc.mss.Load() == 0 {
		dc.mss.Store(info.SndMss)
	}
	if dc.role == "dl" {
		dc.lastCount.Store(info.BytesAcked)
	} else {
		dc.lastCount.Store(info.BytesReceived)
	}
	return rec, true
}

func (s *Session) sampleOne(dc *dataConn) {
	rec, ok := s.sampleConn(dc, s.now())
	if !ok {
		return
	}
	s.mu.Lock()
	s.tcp = append(s.tcp, rec)
	s.mu.Unlock()
}

// sampleAll returns the summed byte counters of dl and ul connections, used for the live view. A closed connection
// keeps contributing its last counter: dropping it would make the sum fall when the client closes streams at the end
// of a phase, and the unsigned difference in runSampler would wrap to about 2^64 bytes.
func (s *Session) sampleAll() (dlAcked, ulReceived uint64) {
	t := s.now()
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, dc := range s.conns {
		if !dc.closed.Load() {
			if rec, ok := s.sampleConn(dc, t); ok {
				s.tcp = append(s.tcp, rec)
			}
		}
		if dc.role == "dl" {
			dlAcked += dc.lastCount.Load()
		} else {
			ulReceived += dc.lastCount.Load()
		}
	}
	return dlAcked, ulReceived
}

func (s *Session) runSampler(stop <-chan struct{}) {
	interval := protocol.Ms(s.prm.SampleIntervalMs)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	var history [liveWindowTicks + 1]uint64
	filled := 0
	lastPhase := ""
	tick := 0
	for {
		select {
		case <-stop:
			return
		case <-s.ctx.Done():
			return
		case <-ticker.C:
		}
		dl, ul := s.sampleAll()
		phase := s.phase()
		total := dl
		if phase == protocol.PhaseUpload {
			total = ul
		}
		if phase != lastPhase {
			filled = 0
			lastPhase = phase
		}
		copy(history[:], history[1:])
		history[liveWindowTicks] = total
		filled++
		tick++
		if tick%int(max(250*time.Millisecond/interval, 1)) != 0 {
			continue
		}
		if phase != protocol.PhaseIdle && phase != protocol.PhaseDownload && phase != protocol.PhaseUpload {
			continue
		}
		mbps := 0.0
		if filled > liveWindowTicks && phase != protocol.PhaseIdle && history[liveWindowTicks] >= history[0] {
			window := float64(liveWindowTicks) * interval.Seconds()
			mbps = float64(history[liveWindowTicks]-history[0]) * 8 / window / 1e6
		}
		s.sendLive(phase, mbps)
	}
}

func (s *Session) sendLive(phase string, mbps float64) {
	msg := protocol.Live{Type: "live", Phase: phase, T: s.now(), Mbps: mbps}
	if rtt := s.lastRttUs.Load(); rtt >= 0 {
		msg.RttMs = msPtr(rtt)
	}
	if rtt := s.lastUDPRttUs.Load(); rtt >= 0 {
		msg.UDPRttMs = msPtr(rtt)
	}
	s.mu.Lock()
	if j, ok := s.liveJitter.value(phase); ok {
		msg.JitterMs = &j
	}
	msg.UDPLossPct = s.liveUDPLoss(phase, msg.T)
	s.mu.Unlock()
	s.send(msg)
}
