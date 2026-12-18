package main

import (
	"context"
	"errors"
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
	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"

	"github.com/statelite/statelite/server/internal/api"
	"github.com/statelite/statelite/server/internal/config"
	"github.com/statelite/statelite/server/internal/interpret"
	"github.com/statelite/statelite/server/internal/store"
	"github.com/statelite/statelite/server/internal/token"
)

var version = "dev"

type cfg struct {
	Listen             string        `env:"API_LISTEN" envDefault:":8080"`
	DatabaseURL        string        `env:"DATABASE_URL,required"`
	DBMaxConns         int32         `env:"DB_MAX_CONNS" envDefault:"10"`
	SigningKey         string        `env:"SESSION_SIGNING_KEY,required"`
	AppOrigin          string        `env:"APP_ORIGIN,required"`
	TrustedProxies     string        `env:"TRUSTED_PROXIES" envDefault:"127.0.0.1/32,::1/128,172.16.0.0/12"`
	TestAllowlist      string        `env:"TEST_ALLOWLIST"`
	DefaultNodeRegion  string        `env:"DEFAULT_NODE_REGION" envDefault:"VN"`
	HeartbeatWindow    time.Duration `env:"NODE_HEARTBEAT_WINDOW" envDefault:"2m"`
	RateDevicePerHour  int           `env:"RATE_LIMIT_DEVICE_PER_HOUR" envDefault:"10"`
	RateIPPerHour      int           `env:"RATE_LIMIT_IP_PER_HOUR" envDefault:"60"`
	AllowHidePoint     bool          `env:"PRIVACY_ALLOW_HIDE_POINT" envDefault:"true"`
	FeatureInterpret   bool          `env:"FEATURE_INTERPRETATION" envDefault:"false"`
	ParamsFile         string        `env:"PARAMS_FILE" envDefault:"/etc/statelite/measurement-params.yaml"`
	ThresholdsFile     string        `env:"THRESHOLDS_FILE" envDefault:"/etc/statelite/usage-thresholds.yaml"`
	EstimateDlMbps     float64       `env:"ESTIMATE_DL_MBPS" envDefault:"500"`
	EstimateUlMbps     float64       `env:"ESTIMATE_UL_MBPS" envDefault:"80"`
	NodeScheme         string        `env:"NODE_SCHEME" envDefault:"https"`
	TokenTTL           time.Duration `env:"SESSION_TOKEN_TTL" envDefault:"120s"`
	RefTargets         string        `env:"REF_TARGETS"`
	GoogleClientID     string        `env:"AUTH_GOOGLE_CLIENT_ID"`
	GoogleClientSecret string        `env:"AUTH_GOOGLE_CLIENT_SECRET"`
	AdminEmails        string        `env:"ADMIN_EMAILS"`
	AuthDevLogin       bool          `env:"AUTH_DEV_LOGIN" envDefault:"false"`
}

func parseEmails(list string) []string {
	var out []string
	for _, item := range strings.Split(list, ",") {
		if item = strings.ToLower(strings.TrimSpace(item)); item != "" {
			out = append(out, item)
		}
	}
	return out
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("service", "api")
	if err := run(logger); err != nil {
		logger.Error("api stopped", "err", err)
		os.Exit(1)
	}
}

func parsePrefixes(list string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, item := range strings.Split(list, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		p, err := netip.ParsePrefix(item)
		if err != nil {
			return nil, fmt.Errorf("prefix %q: %w", item, err)
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

// parseRefTargets reads "id=host:port,id=host:port". Each target is an outbound connection from every node, so
// adding one needs the owner's approval (CLAUDE.md rule 5).
func parseRefTargets(list string) ([]api.RefTarget, error) {
	var out []api.RefTarget
	for _, item := range strings.Split(list, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		id, addr, ok := strings.Cut(item, "=")
		if !ok || id == "" || len(id) > 64 {
			return nil, fmt.Errorf("%q: want id=host:port", item)
		}
		if _, _, err := net.SplitHostPort(addr); err != nil {
			return nil, fmt.Errorf("%q: %w", item, err)
		}
		out = append(out, api.RefTarget{ID: id, Addr: addr})
	}
	return out, nil
}

func run(logger *slog.Logger) error {
	var c cfg
	if err := env.Parse(&c); err != nil {
		return err
	}
	trusted, err := parsePrefixes(c.TrustedProxies)
	if err != nil {
		return fmt.Errorf("TRUSTED_PROXIES: %w", err)
	}
	allowlist, err := parsePrefixes(c.TestAllowlist)
	if err != nil {
		return fmt.Errorf("TEST_ALLOWLIST: %w", err)
	}
	refTargets, err := parseRefTargets(c.RefTargets)
	if err != nil {
		return fmt.Errorf("REF_TARGETS: %w", err)
	}
	if c.GoogleClientID != "" && c.GoogleClientSecret == "" {
		return fmt.Errorf("AUTH_GOOGLE_CLIENT_SECRET is required with AUTH_GOOGLE_CLIENT_ID")
	}
	if c.AuthDevLogin && strings.HasPrefix(c.AppOrigin, "https://") {
		return fmt.Errorf("AUTH_DEV_LOGIN signs in without a password and is refused on an https APP_ORIGIN")
	}
	key, err := token.ParsePrivateKey(c.SigningKey)
	if err != nil {
		return fmt.Errorf("SESSION_SIGNING_KEY: %w", err)
	}
	params, err := config.LoadParams(c.ParamsFile)
	if err != nil {
		return err
	}
	var thresholds *interpret.Thresholds
	if c.FeatureInterpret {
		if thresholds, err = interpret.Load(c.ThresholdsFile); err != nil {
			return err
		}
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	pool, err := store.Open(ctx, c.DatabaseURL, c.DBMaxConns)
	if err != nil {
		return err
	}
	defer pool.Close()
	riverClient, err := river.NewClient[pgx.Tx](riverpgxv5.New(pool), &river.Config{})
	if err != nil {
		return fmt.Errorf("river insert client: %w", err)
	}

	srv := api.NewServer(api.Config{
		AppOrigin: strings.TrimRight(c.AppOrigin, "/"), CookieSecure: strings.HasPrefix(c.AppOrigin, "https://"),
		TrustedProxies: trusted, Allowlist: allowlist, DefaultNodeRegion: c.DefaultNodeRegion, HeartbeatWindow: c.HeartbeatWindow,
		RateDevicePerHour: c.RateDevicePerHour, RateIPPerHour: c.RateIPPerHour, AllowHidePoint: c.AllowHidePoint,
		FeatureInterpret: c.FeatureInterpret && thresholds != nil, EngineVersion: version,
		EstimateDlMbps: c.EstimateDlMbps, EstimateUlMbps: c.EstimateUlMbps, NodeScheme: c.NodeScheme,
		RefTargets: refTargets, GoogleClientID: c.GoogleClientID, GoogleClientSecret: c.GoogleClientSecret,
		AdminEmails: parseEmails(c.AdminEmails), DevLogin: c.AuthDevLogin,
	}, store.New(pool), token.NewSigner(key, c.TokenTTL), params, thresholds, riverClient, logger)
	if err := srv.ReloadGeofeed(ctx); err != nil {
		logger.Warn("initial geofeed load", "err", err)
	}
	go srv.RunGeofeedReloader(ctx)

	httpServer := &http.Server{
		Addr: c.Listen, Handler: srv.Handler(),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 60 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 120 * time.Second,
		MaxHeaderBytes: 64 << 10,
	}
	errCh := make(chan error, 1)
	go func() { errCh <- httpServer.ListenAndServe() }()
	logger.Info("api listening", "addr", c.Listen, "version", version, "allowlistPrefixes", len(allowlist))
	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return httpServer.Shutdown(shutdownCtx)
}
