package node

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"time"

	"github.com/statelite/statelite/server/internal/protocol"
)

func (sess *Session) runPhase(phase string) {
	switch phase {
	case protocol.PhaseIdle:
		sess.runIdle()
	case protocol.PhaseDownload:
		sess.runLoad(phase, "dl", sess.prm.DlStreams, sess.prm.DlDurationMs)
	case protocol.PhaseUpload:
		sess.runLoad(phase, "ul", sess.prm.UlStreams, sess.prm.UlDurationMs)
	case protocol.PhaseBrowse:
		sess.runClientPhase(phase, browseDeadline)
	case protocol.PhaseStream:
		sess.runClientPhase(phase, protocol.Ms(sess.prm.StreamDurationMs)+streamExtra)
	}
}

func (sess *Session) runIdle() {
	tStart := sess.now()
	sess.setPhase(protocol.PhaseIdle)
	duration := sess.prm.IdleProbeCount * sess.prm.ProbeIntervalMs
	sess.send(protocol.PhaseStart{Type: "phase_start", Phase: protocol.PhaseIdle, T: tStart, DurationMs: duration})
	stopUDP := sess.startUDP(protocol.PhaseIdle)
	pathDone := make(chan struct{})
	if sess.prm.PathRounds > 0 && len(sess.pathPrefixes) > 0 {
		go func() {
			sess.probePath(sess.pathPrefixes)
			close(pathDone)
		}()
	} else {
		close(pathDone)
	}
	reason := "duration"
	if !sess.probeLoop(protocol.PhaseIdle, sess.prm.IdleProbeCount, nil) {
		reason = "aborted"
	}
	<-pathDone
	stopUDP()
	sess.endPhase(protocol.PhaseIdle, tStart, reason)
}

func (sess *Session) runLoad(phase, dir string, streams, durationMs int) {
	ps := newPhaseState(phase, dir, streams)
	sess.setPending(ps)
	defer sess.setPending(nil)
	sess.send(protocol.OpenStreams{Type: "open_streams", Phase: phase, Dir: dir, Streams: streams})
	got := ps.collect(sess.ctx, protocol.Ms(sess.prm.ConnectTimeoutMs))
	if got == 0 {
		close(ps.done)
		t := sess.now()
		sess.recordPhase(protocol.PhaseRecord{Type: "phase", Name: phase, TStart: t, TEnd: t, Reason: "no_streams"})
		sess.send(protocol.PhaseEnd{Type: "phase_end", Phase: phase, T: t, Reason: "no_streams"})
		return
	}
	sess.sampleAll()
	tStart := sess.now()
	sess.setPhase(phase)
	sess.send(protocol.PhaseStart{Type: "phase_start", Phase: phase, T: tStart, DurationMs: durationMs})
	close(ps.started)
	probeStop := make(chan struct{})
	probeDone := make(chan struct{})
	go func() {
		sess.probeLoop(phase, 0, probeStop)
		close(probeDone)
	}()
	stopUDP := sess.startUDP(phase)
	reason := "duration"
	if !sess.sleep(protocol.Ms(durationMs)) {
		reason = "aborted"
	}
	sess.sampleAll()
	tEnd := sess.now()
	stopUDP()
	close(probeStop)
	<-probeDone
	close(ps.done)
	waitTimeout(&ps.wg, 3*time.Second)
	sess.setPhase("")
	sess.recordPhase(protocol.PhaseRecord{Type: "phase", Name: phase, TStart: tStart, TEnd: tEnd, Reason: reason})
	sess.send(protocol.PhaseEnd{Type: "phase_end", Phase: phase, T: tEnd, Reason: reason})
}

func (ps *phaseState) collect(ctx context.Context, timeout time.Duration) int {
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	got := 0
	for got < ps.want {
		select {
		case <-ps.arrived:
			got++
		case <-timer.C:
			return got
		case <-ctx.Done():
			return got
		}
	}
	return got
}

func (sess *Session) runClientPhase(phase string, deadline time.Duration) {
	tStart := sess.now()
	sess.setPhase(phase)
	sess.send(protocol.PhaseStart{Type: "phase_start", Phase: phase, T: tStart, DurationMs: int(deadline.Milliseconds())})
	timer := time.NewTimer(deadline)
	defer timer.Stop()
	reason := "timeout"
wait:
	for {
		select {
		case kind := <-sess.metricsCh:
			if kind == phase {
				reason = "done"
				break wait
			}
		case <-timer.C:
			break wait
		case <-sess.ctx.Done():
			reason = "aborted"
			break wait
		}
	}
	sess.endPhase(phase, tStart, reason)
}

func (sess *Session) endPhase(phase string, tStart int64, reason string) {
	tEnd := sess.now()
	sess.setPhase("")
	sess.recordPhase(protocol.PhaseRecord{Type: "phase", Name: phase, TStart: tStart, TEnd: tEnd, Reason: reason})
	sess.send(protocol.PhaseEnd{Type: "phase_end", Phase: phase, T: tEnd, Reason: reason})
}

func (sess *Session) recordPhase(rec protocol.PhaseRecord) {
	sess.mu.Lock()
	sess.phases = append(sess.phases, rec)
	sess.mu.Unlock()
}

func (sess *Session) probeLoop(phase string, count int, stop <-chan struct{}) bool {
	ticker := time.NewTicker(protocol.Ms(sess.prm.ProbeIntervalMs))
	defer ticker.Stop()
	for sent := 0; count == 0 || sent < count; {
		sess.sendProbe(phase)
		sent++
		if count > 0 && sent >= count {
			return sess.sleep(protocol.Ms(sess.prm.ProbeIntervalMs))
		}
		select {
		case <-ticker.C:
		case <-stop:
			return true
		case <-sess.ctx.Done():
			return false
		}
	}
	return true
}

func (sess *Session) sendProbe(phase string) {
	sess.mu.Lock()
	seq := len(sess.probes) + 1
	t := sess.now()
	wire := probeID()
	sess.probeIndex[wire] = len(sess.probes)
	sess.probes = append(sess.probes, protocol.ProbeRecord{Type: "probe", Seq: seq, Phase: phase, TSent: t})
	sess.mu.Unlock()
	sess.send(protocol.Probe{Type: "probe", Seq: wire, T: t})
}

// probeID is what the browser must send back. It is random so that a client cannot answer a probe before it
// arrives and fake a low latency; 52 bits stay exact in a JavaScript number.
func probeID() int {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return int(binary.BigEndian.Uint64(b[:])>>12) | 1
}

func (sess *Session) ackProbe(wire int) {
	t := sess.now()
	sess.mu.Lock()
	defer sess.mu.Unlock()
	i, ok := sess.probeIndex[wire]
	if !ok || sess.probes[i].TRecv != nil {
		return
	}
	sess.probes[i].TRecv = &t
	rtt := t - sess.probes[i].TSent
	sess.lastRttUs.Store(rtt)
	sess.liveJitter.add(sess.probes[i].Phase, rtt)
}
