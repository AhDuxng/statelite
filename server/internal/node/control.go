package node

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/netip"
	"time"

	"github.com/coder/websocket"

	"github.com/statelite/statelite/server/internal/protocol"
)

const (
	sessionHardLimit = 4 * time.Minute
	browseDeadline   = 60 * time.Second
	streamExtra      = 20 * time.Second
	controlReadLimit = 64 << 10
)

func (s *Server) handleControl(w http.ResponseWriter, r *http.Request) {
	claims, err := s.verifier.Verify(r.URL.Query().Get("token"), s.clientPrefix(r), time.Now())
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}
	if !protocol.ValidMode(claims.Mode) {
		http.Error(w, "invalid mode", http.StatusBadRequest)
		return
	}
	ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: []string{s.appHost}})
	if err != nil {
		return
	}
	ws.SetReadLimit(controlReadLimit)
	_, cc := tcpConnFromContext(r.Context())
	if cc == "" {
		cc = s.cfg.CcAlgo
	}
	ctx, cancel := context.WithTimeout(context.Background(), sessionHardLimit)
	defer cancel()
	sess := newSession(ctx, claims, ws, cc)
	if addrPort, err := netip.ParseAddrPort(r.RemoteAddr); err == nil {
		sess.clientAddr = addrPort.Addr()
	}
	if err := s.registry.Claim(sess, claims.ExpiresAt.Time, time.Now()); err != nil {
		code := websocket.StatusTryAgainLater
		if errors.Is(err, errUsed) {
			code = websocket.StatusPolicyViolation
		}
		ws.Close(code, err.Error())
		return
	}
	defer s.registry.Release(sess.sid)
	logger := s.logger.With("sessionId", sess.sid, "mode", claims.Mode)
	logger.Info("session started", "ccAlgo", cc)
	reason := s.runSession(sess)
	sess.send(protocol.End{Type: "end", Reason: reason})
	ws.Close(websocket.StatusNormalClosure, "")
	sess.cancel()
	path, err := s.spool.Write(sess.records(s.cfg, reason))
	if err != nil {
		logger.Error("spool write failed", "err", err)
		return
	}
	logger.Info("session spooled", "reason", reason, "path", path)
	s.uploader.Notify()
}

func (s *Server) runSession(sess *Session) string {
	stopSampler := make(chan struct{})
	samplerDone := make(chan struct{})
	readerDone := make(chan struct{})
	go func() {
		sess.readControl()
		close(readerDone)
	}()
	go func() {
		sess.runSampler(stopSampler)
		close(samplerDone)
	}()
	defer func() {
		close(stopSampler)
		<-samplerDone
	}()
	sess.send(protocol.Hello{
		Type: "hello", Sid: sess.sid, Protocol: protocol.Version, Node: s.cfg.NodeID,
		T0Wall: sess.t0Wall.Format(time.RFC3339Nano), Mode: sess.claims.Mode, Prm: sess.prm,
	})
	sess.pathPrefixes = s.cfg.PathPrefixes
	if s.udp != nil && sess.prm.UDPIntervalMs > 0 && protocol.HasLoadOrIdle(sess.claims.Mode) {
		sess.setupUDP(s.udp)
	}
	defer sess.finishUDP()
	for i, phase := range protocol.PhasesForMode(sess.claims.Mode) {
		if i > 0 && phase == protocol.PhaseUpload && sess.claims.Mode != protocol.ModeUpload {
			if !sess.sleep(protocol.Ms(sess.prm.GapMs)) {
				break
			}
		}
		if sess.ctx.Err() != nil {
			break
		}
		sess.runPhase(phase)
	}
	select {
	case <-readerDone:
		return "client_closed"
	default:
	}
	if errors.Is(sess.ctx.Err(), context.DeadlineExceeded) {
		return "timeout"
	}
	if sess.ctx.Err() != nil {
		return "client_closed"
	}
	return "complete"
}

func (sess *Session) readControl() {
	defer sess.cancel()
	for {
		_, data, err := sess.ctrl.Read(sess.ctx)
		if err != nil {
			return
		}
		var env protocol.Envelope
		if json.Unmarshal(data, &env) != nil {
			continue
		}
		switch env.Type {
		case "probe_ack":
			var ack protocol.ProbeAck
			if json.Unmarshal(data, &ack) == nil {
				sess.ackProbe(ack.Seq)
			}
		case "udp_offer", "udp_skip":
			var offer protocol.UDPOffer
			if json.Unmarshal(data, &offer) == nil {
				select {
				case sess.udpOffers <- offer.Sdp:
				default:
				}
			}
		case "udp_report":
			var report protocol.UDPReport
			if json.Unmarshal(data, &report) == nil {
				select {
				case sess.udpReports <- report.Received:
				default:
				}
			}
		case "client_metrics":
			sess.handleClientMetrics(data)
		case "client_event":
			var ev protocol.ClientEvent
			if json.Unmarshal(data, &ev) == nil && validEventName(ev.Name) {
				sess.mu.Lock()
				sess.clientEvents = append(sess.clientEvents, protocol.ClientEventRecord{Type: "client_event", Name: ev.Name, T: sess.now()})
				sess.mu.Unlock()
			}
		}
	}
}

func (sess *Session) handleClientMetrics(data []byte) {
	var m protocol.ClientMetrics
	if json.Unmarshal(data, &m) != nil {
		return
	}
	switch m.Kind {
	case "browse", "stream", "env":
	default:
		return
	}
	sess.mu.Lock()
	if len(sess.client) < 32 {
		sess.client = append(sess.client, protocol.ClientRecord{Type: "client", Kind: m.Kind, T: sess.now(), Payload: m.Payload})
	}
	sess.mu.Unlock()
	select {
	case sess.metricsCh <- m.Kind:
	default:
	}
}

func validEventName(name string) bool {
	return name == "visibility_hidden" || name == "visibility_visible" || name == "error"
}

func (sess *Session) send(msg any) {
	data, err := json.Marshal(msg)
	if err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = sess.ctrl.Write(ctx, websocket.MessageText, data)
}

func (sess *Session) sleep(d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return true
	case <-sess.ctx.Done():
		return false
	}
}

func waitTimeout(wg interface{ Wait() }, d time.Duration) {
	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(d):
	}
}
