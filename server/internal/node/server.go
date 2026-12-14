package node

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"

	"github.com/statelite/statelite/server/internal/netclass"
	"github.com/statelite/statelite/server/internal/tcpinfo"
	"github.com/statelite/statelite/server/internal/token"
)

type Config struct {
	NodeID        string
	Version       string
	Listen        string
	AppOrigin     string
	CcAlgo        string
	MaxSessions   int
	CheckClientIP bool
	MediaDir      string
	MsgSizeMax    int
	UDPListen     string
	UDPPublicIPs  []string
	PathPrefixes  []netip.Prefix
}

type Server struct {
	cfg      Config
	verifier *token.Verifier
	registry *Registry
	spool    *Spool
	uploader *Uploader
	logger   *slog.Logger
	appHost  string
	httpSrv  *http.Server
	payload  *Payload
	udp      *UDPProbe
}

func NewServer(cfg Config, verifier *token.Verifier, spool *Spool, uploader *Uploader, logger *slog.Logger) (*Server, error) {
	origin, err := url.Parse(cfg.AppOrigin)
	if err != nil || origin.Host == "" {
		return nil, fmt.Errorf("invalid APP_ORIGIN %q", cfg.AppOrigin)
	}
	payload, err := NewPayload(cfg.MsgSizeMax)
	if err != nil {
		return nil, fmt.Errorf("payload: %w", err)
	}
	s := &Server{
		payload:  payload,
		cfg:      cfg,
		verifier: verifier,
		registry: NewRegistry(cfg.MaxSessions),
		spool:    spool,
		uploader: uploader,
		logger:   logger,
		appHost:  origin.Host,
	}
	if cfg.UDPListen != "" {
		s.udp, err = NewUDPProbe(cfg.UDPListen, cfg.UDPPublicIPs)
		if err != nil {
			return nil, err
		}
	}
	return s, nil
}

func (s *Server) Registry() *Registry { return s.registry }

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	mux.HandleFunc("GET /readyz", s.handleReady)
	mux.HandleFunc("GET /v1/ping", s.handlePing)
	mux.HandleFunc("GET /v1/ws/control", s.handleControl)
	mux.HandleFunc("GET /v1/ws/data", s.handleData)
	mux.HandleFunc("GET /v1/page/{token}/manifest.json", s.handlePageManifest)
	mux.HandleFunc("GET /v1/page/{token}/obj/{name}", s.handlePageObject)
	mux.HandleFunc("GET /v1/media/{token}/{file...}", s.handleMedia)
	return mux
}

type ccConn struct {
	*net.TCPConn
	cc string
}

type ccListener struct {
	net.Listener
	algo   string
	logger *slog.Logger
}

func (l *ccListener) Accept() (net.Conn, error) {
	conn, err := l.Listener.Accept()
	if err != nil {
		return nil, err
	}
	tcpConn, ok := conn.(*net.TCPConn)
	if !ok {
		return conn, nil
	}
	actual, err := tcpinfo.SetCongestion(tcpConn, l.algo)
	if err != nil {
		l.logger.Warn("set congestion control", "algo", l.algo, "err", err)
		actual, _ = tcpinfo.SetCongestion(tcpConn, "")
	}
	return &ccConn{TCPConn: tcpConn, cc: strings.TrimRight(actual, "\x00")}, nil
}

type connKey struct{}

func (s *Server) Serve(ctx context.Context, rawListener net.Listener, tlsConfig *tls.Config) error {
	ccL := &ccListener{Listener: rawListener, algo: s.cfg.CcAlgo, logger: s.logger}
	// HTTP/2 must stay off: it would multiplex every browser stream onto one TCP flow and
	// the "parallel streams" would no longer be separate connections (CLAUDE.md rule 3).
	tlsConfig.NextProtos = []string{"http/1.1"}
	tlsConfig.MinVersion = tls.VersionTLS12
	s.httpSrv = &http.Server{
		Handler:           s.Handler(),
		TLSConfig:         tlsConfig,
		TLSNextProto:      map[string]func(*http.Server, *tls.Conn, http.Handler){},
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       60 * time.Second,
		ConnContext: func(ctx context.Context, c net.Conn) context.Context {
			return context.WithValue(ctx, connKey{}, c)
		},
		ErrorLog: slog.NewLogLogger(s.logger.Handler(), slog.LevelDebug),
	}
	tlsListener := tls.NewListener(ccL, tlsConfig)
	errCh := make(chan error, 1)
	go func() { errCh <- s.httpSrv.Serve(tlsListener) }()
	s.logger.Info("node listening", "addr", rawListener.Addr().String(), "ccAlgo", s.cfg.CcAlgo)
	select {
	case err := <-errCh:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
		return nil
	}
}

func (s *Server) Shutdown(ctx context.Context) error {
	s.registry.Drain()
	s.registry.WaitIdle(ctx)
	if s.udp != nil {
		s.udp.Close()
	}
	if s.httpSrv == nil {
		return nil
	}
	return s.httpSrv.Shutdown(ctx)
}

func tcpConnFromContext(ctx context.Context) (*net.TCPConn, string) {
	c, _ := ctx.Value(connKey{}).(net.Conn)
	if tlsConn, ok := c.(*tls.Conn); ok {
		c = tlsConn.NetConn()
	}
	switch v := c.(type) {
	case *ccConn:
		return v.TCPConn, v.cc
	case *net.TCPConn:
		return v, ""
	}
	return nil, ""
}

func (s *Server) clientPrefix(r *http.Request) string {
	if !s.cfg.CheckClientIP {
		return ""
	}
	addrPort, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil {
		return "invalid"
	}
	return netclass.ClientPrefix(addrPort.Addr())
}

func (s *Server) corsHeaders(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Access-Control-Allow-Origin", s.cfg.AppOrigin)
	h.Set("Timing-Allow-Origin", s.cfg.AppOrigin)
	h.Set("Vary", "Origin")
	h.Set("Cache-Control", "no-store")
}

func (s *Server) handlePing(w http.ResponseWriter, _ *http.Request) {
	s.corsHeaders(w)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleReady(w http.ResponseWriter, _ *http.Request) {
	if s.registry.Draining() || !s.spool.Writable() {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	w.WriteHeader(http.StatusOK)
}
