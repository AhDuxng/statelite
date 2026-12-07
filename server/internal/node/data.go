package node

import (
	"context"
	"crypto/rand"
	"io"
	"net/http"
	"strconv"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"

	"github.com/statelite/statelite/server/internal/protocol"
)

type Payload struct {
	buf []byte
}

func NewPayload(maxSize int) (*Payload, error) {
	buf := make([]byte, maxSize)
	if _, err := rand.Read(buf); err != nil {
		return nil, err
	}
	return &Payload{buf: buf}, nil
}

type countingWriter struct {
	n *atomic.Int64
}

func (c countingWriter) Write(p []byte) (int, error) {
	c.n.Add(int64(len(p)))
	return len(p), nil
}

func (s *Server) handleData(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	claims, err := s.verifier.VerifyActive(q.Get("token"), s.clientPrefix(r))
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}
	dir := q.Get("dir")
	stream, _ := strconv.Atoi(q.Get("stream"))
	sess := s.registry.Get(claims.Sid)
	if sess == nil || (dir != "dl" && dir != "ul") {
		http.Error(w, "no active session", http.StatusConflict)
		return
	}
	ps := sess.pendingFor(dir)
	if ps == nil || isClosed(ps.started) {
		http.Error(w, "phase not open", http.StatusConflict)
		return
	}
	tcpConn, cc := tcpConnFromContext(r.Context())
	if tcpConn == nil {
		http.Error(w, "no tcp conn", http.StatusInternalServerError)
		return
	}
	ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		OriginPatterns:  []string{s.appHost},
		CompressionMode: websocket.CompressionDisabled,
	})
	if err != nil {
		return
	}
	dc := &dataConn{role: dir, stream: stream, ws: ws, tcp: tcpConn, cc: cc, tOpen: sess.now()}
	sess.addConn(dc)
	sess.sampleOne(dc)
	ps.wg.Add(1)
	defer ps.wg.Done()
	select {
	case ps.arrived <- dc:
	default:
		ws.Close(websocket.StatusPolicyViolation, "too many streams")
		dc.finish(sess)
		return
	}
	select {
	case <-ps.started:
	case <-ps.done:
		ws.Close(websocket.StatusNormalClosure, "")
		dc.finish(sess)
		return
	case <-sess.ctx.Done():
		ws.CloseNow()
		dc.finish(sess)
		return
	}
	if dir == "dl" {
		s.pushDownload(sess, dc, ps)
	} else {
		s.readUpload(sess, dc, ps)
	}
	dc.finish(sess)
}

func (dc *dataConn) finish(sess *Session) {
	if dc.closed.Swap(true) {
		return
	}
	sess.sampleOne(dc)
	dc.tClose.Store(sess.now())
}

func (s *Server) pushDownload(sess *Session, dc *dataConn, ps *phaseState) {
	size := sess.prm.MsgSizeInitial
	maxSize := min(sess.prm.MsgSizeMax, len(s.payload.buf))
	var sentOnStream int64
	ctx, cancel := context.WithTimeout(sess.ctx, protocol.Ms(sess.prm.DlDurationMs)+10*time.Second)
	defer cancel()
	for {
		select {
		case <-ps.done:
			dc.ws.Close(websocket.StatusNormalClosure, "phase end")
			return
		default:
		}
		if err := dc.ws.Write(ctx, websocket.MessageBinary, s.payload.buf[:size]); err != nil {
			return
		}
		dc.appBytes.Add(int64(size))
		sentOnStream += int64(size)
		if size < maxSize && sentOnStream > int64(16*size) {
			size = min(size*2, maxSize)
		}
	}
}

func (s *Server) readUpload(sess *Session, dc *dataConn, ps *phaseState) {
	dc.ws.SetReadLimit(int64(sess.prm.MsgSizeMax) + 1024)
	go func() {
		select {
		case <-ps.done:
		case <-sess.ctx.Done():
		}
		dc.ws.Close(websocket.StatusNormalClosure, "phase end")
	}()
	buf := make([]byte, 64<<10)
	counter := countingWriter{n: &dc.appBytes}
	for {
		_, reader, err := dc.ws.Reader(sess.ctx)
		if err != nil {
			return
		}
		if _, err := io.CopyBuffer(counter, reader, buf); err != nil {
			return
		}
	}
}

func isClosed(ch chan struct{}) bool {
	select {
	case <-ch:
		return true
	default:
		return false
	}
}
