package main

import (
	"context"
	"crypto/tls"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/caarlos0/env/v11"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	"github.com/statelite/statelite/server/internal/node"
	"github.com/statelite/statelite/server/internal/token"
)

var version = "dev"

type config struct {
	NodeID           string        `env:"NODE_ID,required"`
	PublicHost       string        `env:"NODE_PUBLIC_HOST" envDefault:"localhost"`
	AppOrigin        string        `env:"APP_ORIGIN,required"`
	CentralURL       string        `env:"CENTRAL_URL,required"`
	APIKey           string        `env:"NODE_API_KEY,required"`
	VerifyKey        string        `env:"SESSION_VERIFY_KEY,required"`
	Listen           string        `env:"NODE_LISTEN" envDefault:":443"`
	TLSMode          string        `env:"NODE_TLS_MODE" envDefault:"files"`
	TLSCertFile      string        `env:"NODE_TLS_CERT_FILE"`
	TLSKeyFile       string        `env:"NODE_TLS_KEY_FILE"`
	CcAlgo           string        `env:"NODE_CC_ALGO" envDefault:"bbr"`
	MaxSessions      int           `env:"NODE_MAX_SESSIONS" envDefault:"2"`
	CheckClientIP    bool          `env:"NODE_CHECK_CLIENT_IP" envDefault:"true"`
	MsgSizeMax       int           `env:"NODE_MSG_SIZE_MAX" envDefault:"1048576"`
	SpoolDir         string        `env:"SPOOL_DIR" envDefault:"/var/lib/stl-node/spool"`
	SpoolRetention   time.Duration `env:"SPOOL_ACKED_RETENTION" envDefault:"168h"`
	UploadBackoffMax time.Duration `env:"UPLOAD_BACKOFF_MAX" envDefault:"10m"`
	MediaDir         string        `env:"MEDIA_DIR" envDefault:"/var/lib/stl-node/media"`
	MetricsListen    string        `env:"METRICS_LISTEN" envDefault:"127.0.0.1:9100"`
	UDPListen        string        `env:"NODE_UDP_LISTEN"`
	UDPPublicIPs     []string      `env:"NODE_UDP_PUBLIC_IPS"`
	StarlinkPrefixes string        `env:"NODE_STARLINK_PREFIXES" envDefault:"/etc/statelite/starlink-as14593.txt"`
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("service", "node")
	if len(os.Args) > 1 && os.Args[1] == "resend" {
		if err := resend(os.Args[2:]); err != nil {
			logger.Error("resend", "err", err)
			os.Exit(1)
		}
		return
	}
	if err := run(logger); err != nil {
		logger.Error("node stopped", "err", err)
		os.Exit(1)
	}
}

func resend(args []string) error {
	fs := flag.NewFlagSet("resend", flag.ContinueOnError)
	since := fs.Duration("since", 24*time.Hour, "move acked files newer than this back to pending")
	if err := fs.Parse(args); err != nil {
		return err
	}
	dir := os.Getenv("SPOOL_DIR")
	if dir == "" {
		dir = "/var/lib/stl-node/spool"
	}
	spool, err := node.NewSpool(dir)
	if err != nil {
		return err
	}
	n, err := spool.Resend(*since, time.Now())
	fmt.Printf("moved %d files back to pending\n", n)
	return err
}

func run(logger *slog.Logger) error {
	var cfg config
	if err := env.Parse(&cfg); err != nil {
		return fmt.Errorf("config: %w", err)
	}
	pub, err := token.ParsePublicKey(cfg.VerifyKey)
	if err != nil {
		return err
	}
	spool, err := node.NewSpool(cfg.SpoolDir)
	if err != nil {
		return err
	}
	tlsConfig, err := buildTLS(cfg)
	if err != nil {
		return err
	}
	uploader := node.NewUploader(node.UploaderConfig{
		NodeID: cfg.NodeID, CentralURL: strings.TrimRight(cfg.CentralURL, "/"), APIKey: cfg.APIKey,
		BackoffMax: cfg.UploadBackoffMax, Retention: cfg.SpoolRetention,
	}, spool, &http.Client{Timeout: 90 * time.Second}, logger)
	var pathPrefixes []netip.Prefix
	if cfg.StarlinkPrefixes != "" {
		if pathPrefixes, err = node.LoadPrefixes(cfg.StarlinkPrefixes); err != nil {
			logger.Warn("path probe disabled", "err", err)
		}
	}
	srv, err := node.NewServer(node.Config{
		NodeID: cfg.NodeID, Version: version, Listen: cfg.Listen, AppOrigin: cfg.AppOrigin,
		CcAlgo: cfg.CcAlgo, MaxSessions: cfg.MaxSessions, CheckClientIP: cfg.CheckClientIP,
		MediaDir: cfg.MediaDir, MsgSizeMax: cfg.MsgSizeMax,
		UDPListen: cfg.UDPListen, UDPPublicIPs: cfg.UDPPublicIPs, PathPrefixes: pathPrefixes,
	}, token.NewVerifier(pub, cfg.NodeID), spool, uploader, logger)
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	uploadCtx, cancelUpload := context.WithCancel(context.Background())
	defer cancelUpload()
	go uploader.Run(uploadCtx)
	go uploader.RunHeartbeat(uploadCtx, version, cfg.CcAlgo, srv.Registry().Count, node.DefaultRefProbe)
	go serveMetrics(cfg.MetricsListen, srv, spool, logger)

	listener, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		return fmt.Errorf("listen %s: %w", cfg.Listen, err)
	}
	serveErr := make(chan error, 1)
	go func() { serveErr <- srv.Serve(ctx, listener, tlsConfig) }()
	select {
	case err := <-serveErr:
		if err != nil {
			return err
		}
	case <-ctx.Done():
	}
	logger.Info("shutting down: waiting for running sessions")
	drainCtx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	if err := srv.Shutdown(drainCtx); err != nil && !errors.Is(err, context.DeadlineExceeded) {
		logger.Warn("shutdown", "err", err)
	}
	flushCtx, cancelFlush := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelFlush()
	uploader.Flush(flushCtx)
	return nil
}

func buildTLS(cfg config) (*tls.Config, error) {
	switch cfg.TLSMode {
	case "files":
		return node.FileTLSConfig(cfg.TLSCertFile, cfg.TLSKeyFile)
	case "self":
		return node.SelfSignedTLSConfig([]string{cfg.PublicHost, "localhost", "127.0.0.1"})
	}
	return nil, fmt.Errorf("NODE_TLS_MODE %q not supported (files | self)", cfg.TLSMode)
}

func serveMetrics(addr string, srv *node.Server, spool *node.Spool, logger *slog.Logger) {
	reg := prometheus.NewRegistry()
	reg.MustRegister(
		prometheus.NewGaugeFunc(prometheus.GaugeOpts{Name: "stl_node_active_sessions"}, func() float64 { return float64(srv.Registry().Count()) }),
		prometheus.NewGaugeFunc(prometheus.GaugeOpts{Name: "stl_node_spool_pending"}, func() float64 { return float64(spool.Count("pending")) }),
		prometheus.NewGaugeFunc(prometheus.GaugeOpts{Name: "stl_node_spool_failed"}, func() float64 { return float64(spool.Count("failed")) }),
	)
	mux := http.NewServeMux()
	mux.Handle("/metrics", promhttp.HandlerFor(reg, promhttp.HandlerOpts{}))
	httpSrv := &http.Server{Addr: addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	if err := httpSrv.ListenAndServe(); err != nil {
		logger.Warn("metrics server", "err", err)
	}
}
