package client

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"

	"github.com/statelite/statelite/server/internal/protocol"
)

type Options struct {
	WSBase   string
	Token    string
	Origin   string
	Insecure bool
	UDP      bool
	OnLive   func(protocol.Live)
}

type Summary struct {
	Phases      []string
	EndReason   string
	DlBytes     int64
	UlBytes     int64
	ProbesSeen  int
	UDPReceived int
	LastLive    map[string]protocol.Live
}

type runner struct {
	opts    Options
	ctrl    *websocket.Conn
	hc      *http.Client
	prm     protocol.Params
	summary Summary
	dlBytes atomic.Int64
	ulBytes atomic.Int64
	streams []*websocket.Conn
	mu      sync.Mutex
	upload  context.CancelFunc
	udp     *udpEcho
}

func Run(ctx context.Context, opts Options) (*Summary, error) {
	hc := &http.Client{Transport: &http.Transport{
		TLSClientConfig:   &tls.Config{InsecureSkipVerify: opts.Insecure, NextProtos: []string{"http/1.1"}}, //nolint:gosec
		ForceAttemptHTTP2: false,
		MaxConnsPerHost:   0,
	}}
	r := &runner{opts: opts, hc: hc, summary: Summary{LastLive: map[string]protocol.Live{}}}
	ctrl, _, err := websocket.Dial(ctx, opts.WSBase+"/v1/ws/control?token="+url.QueryEscape(opts.Token), r.dialOptions())
	if err != nil {
		return nil, fmt.Errorf("dial control: %w", err)
	}
	ctrl.SetReadLimit(1 << 20)
	r.ctrl = ctrl
	defer ctrl.CloseNow()
	defer r.closeUDP()
	if err := r.loop(ctx); err != nil {
		return &r.summary, err
	}
	r.summary.DlBytes = r.dlBytes.Load()
	r.summary.UlBytes = r.ulBytes.Load()
	return &r.summary, nil
}

func (r *runner) dialOptions() *websocket.DialOptions {
	h := http.Header{}
	if r.opts.Origin != "" {
		h.Set("Origin", r.opts.Origin)
	}
	return &websocket.DialOptions{HTTPClient: r.hc, HTTPHeader: h, CompressionMode: websocket.CompressionDisabled}
}

func (r *runner) loop(ctx context.Context) error {
	for {
		_, data, err := r.ctrl.Read(ctx)
		if err != nil {
			if r.summary.EndReason != "" {
				return nil
			}
			return fmt.Errorf("read control: %w", err)
		}
		var env protocol.Envelope
		if err := json.Unmarshal(data, &env); err != nil {
			return fmt.Errorf("decode: %w", err)
		}
		if err := r.handle(ctx, env.Type, data); err != nil {
			return err
		}
		if env.Type == "end" {
			return nil
		}
	}
}

func (r *runner) handle(ctx context.Context, kind string, data []byte) error {
	switch kind {
	case "hello":
		var h protocol.Hello
		if err := json.Unmarshal(data, &h); err != nil {
			return err
		}
		r.prm = h.Prm
		return r.startUDP(ctx)
	case "udp_answer":
		var a protocol.UDPAnswer
		if err := json.Unmarshal(data, &a); err != nil {
			return err
		}
		if r.udp != nil {
			return r.udp.accept(a.Sdp)
		}
	case "udp_report_request":
		if r.udp != nil {
			received, n := r.udp.report()
			r.summary.UDPReceived = n
			return r.write(ctx, protocol.UDPReport{Type: "udp_report", Received: received})
		}
	case "probe":
		var p protocol.Probe
		if err := json.Unmarshal(data, &p); err != nil {
			return err
		}
		r.summary.ProbesSeen++
		return r.write(ctx, protocol.ProbeAck{Type: "probe_ack", Seq: p.Seq})
	case "open_streams":
		var o protocol.OpenStreams
		if err := json.Unmarshal(data, &o); err != nil {
			return err
		}
		return r.openStreams(ctx, o)
	case "phase_start":
		var p protocol.PhaseStart
		if err := json.Unmarshal(data, &p); err != nil {
			return err
		}
		r.summary.Phases = append(r.summary.Phases, p.Phase)
		return r.startPhase(ctx, p)
	case "phase_end":
		var p protocol.PhaseEnd
		if err := json.Unmarshal(data, &p); err != nil {
			return err
		}
		r.stopUpload()
		if p.Phase == protocol.PhaseDownload || p.Phase == protocol.PhaseUpload {
			cores := 4
			delay := 2.0
			payload, _ := json.Marshal(protocol.EnvPayload{Phase: p.Phase, LoopDelayP95Ms: &delay, HardwareConcurrency: &cores})
			return r.write(ctx, protocol.ClientMetrics{Type: "client_metrics", Kind: "env", Payload: payload})
		}
	case "live":
		var l protocol.Live
		if err := json.Unmarshal(data, &l); err == nil {
			r.summary.LastLive[l.Phase] = l
			if r.opts.OnLive != nil {
				r.opts.OnLive(l)
			}
		}
	case "end":
		var e protocol.End
		if err := json.Unmarshal(data, &e); err != nil {
			return err
		}
		r.summary.EndReason = e.Reason
	}
	return nil
}

func (r *runner) openStreams(ctx context.Context, o protocol.OpenStreams) error {
	r.mu.Lock()
	r.streams = nil
	r.mu.Unlock()
	var wg sync.WaitGroup
	for i := range o.Streams {
		wg.Add(1)
		go func() {
			defer wg.Done()
			u := r.opts.WSBase + "/v1/ws/data?token=" + url.QueryEscape(r.opts.Token) + "&dir=" + o.Dir + "&stream=" + strconv.Itoa(i)
			ws, _, err := websocket.Dial(ctx, u, r.dialOptions())
			if err != nil {
				return
			}
			ws.SetReadLimit(int64(r.prm.MsgSizeMax) + 1024)
			r.mu.Lock()
			r.streams = append(r.streams, ws)
			r.mu.Unlock()
			if o.Dir == "dl" {
				go r.drain(ctx, ws)
			}
		}()
	}
	wg.Wait()
	return nil
}

func (r *runner) drain(ctx context.Context, ws *websocket.Conn) {
	buf := make([]byte, 64<<10)
	for {
		_, reader, err := ws.Reader(ctx)
		if err != nil {
			return
		}
		n, err := io.CopyBuffer(io.Discard, reader, buf)
		r.dlBytes.Add(n)
		if err != nil {
			return
		}
	}
}

func (r *runner) startPhase(ctx context.Context, p protocol.PhaseStart) error {
	switch p.Phase {
	case protocol.PhaseUpload:
		upCtx, cancel := context.WithCancel(ctx)
		r.upload = cancel
		r.mu.Lock()
		streams := append([]*websocket.Conn(nil), r.streams...)
		r.mu.Unlock()
		frame := make([]byte, 256<<10)
		_, _ = rand.Read(frame)
		for _, ws := range streams {
			go func() {
				for upCtx.Err() == nil {
					if err := ws.Write(upCtx, websocket.MessageBinary, frame); err != nil {
						return
					}
					r.ulBytes.Add(int64(len(frame)))
				}
			}()
		}
	case protocol.PhaseBrowse:
		payload, _ := json.Marshal(protocol.BrowsePayload{RunsMs: []float64{}, Objects: 0})
		return r.write(ctx, protocol.ClientMetrics{Type: "client_metrics", Kind: "browse", Payload: payload})
	case protocol.PhaseStream:
		payload, _ := json.Marshal(protocol.StreamPayload{})
		return r.write(ctx, protocol.ClientMetrics{Type: "client_metrics", Kind: "stream", Payload: payload})
	}
	return nil
}

func (r *runner) stopUpload() {
	if r.upload != nil {
		r.upload()
		r.upload = nil
	}
}

func (r *runner) write(ctx context.Context, msg any) error {
	data, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	wctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return r.ctrl.Write(wctx, websocket.MessageText, data)
}
