package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/caarlos0/env/v11"
	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"

	"github.com/statelite/statelite/server/internal/jobs"
	"github.com/statelite/statelite/server/internal/store"
)

var version = "dev"

type cfg struct {
	DatabaseURL      string        `env:"DATABASE_URL,required"`
	DBMaxConns       int32         `env:"DB_MAX_CONNS" envDefault:"6"`
	PublicDataDir    string        `env:"PUBLIC_DATA_DIR" envDefault:"/srv/public-data"`
	SnapshotInterval time.Duration `env:"SNAPSHOT_INTERVAL" envDefault:"5m"`
	PointTime        string        `env:"PRIVACY_POINT_TIME" envDefault:"date"`
	GeofeedURL       string        `env:"GEOFEED_URL" envDefault:"https://geoip.starlinkisp.net/feed.csv"`
	GeofeedPopsURL   string        `env:"GEOFEED_POPS_URL" envDefault:"https://geoip.starlinkisp.net/pops.csv"`
	MetricsURL       string        `env:"STARLINK_METRICS_URL"`
	SatellitesURL    string        `env:"SATELLITE_CATALOG_URL"`
	CitiesFile       string        `env:"CITIES_FILE"`
	HealthListen     string        `env:"HEALTH_LISTEN" envDefault:":8081"`
	Concurrency      int           `env:"WORKER_CONCURRENCY" envDefault:"2"`
	AlertWebhookURL  string        `env:"ALERT_WEBHOOK_URL"`
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("service", "worker")
	if err := run(logger); err != nil {
		logger.Error("worker stopped", "err", err)
		os.Exit(1)
	}
}

func loadCities(path string) ([]jobs.City, error) {
	if path == "" {
		return nil, nil
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("cities: %w", err)
	}
	var cities []jobs.City
	if err := json.Unmarshal(b, &cities); err != nil {
		return nil, fmt.Errorf("cities: %w", err)
	}
	return cities, nil
}

func run(logger *slog.Logger) error {
	var c cfg
	if err := env.Parse(&c); err != nil {
		return err
	}
	cities, err := loadCities(c.CitiesFile)
	if err != nil {
		return err
	}
	loc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		loc = time.FixedZone("ICT", 7*3600)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	pool, err := store.Open(ctx, c.DatabaseURL, c.DBMaxConns)
	if err != nil {
		return err
	}
	defer pool.Close()
	st := store.New(pool)

	workers := river.NewWorkers()
	jobs.Register(workers, jobs.Deps{
		Store: st, Logger: logger, Location: loc,
		Snapshots:       &jobs.SnapshotWriter{Store: st, Dir: c.PublicDataDir, PointDateOnly: c.PointTime == "date", EngineVersion: version, Cities: cities},
		Geofeed:         jobs.GeofeedConfig{FeedURL: c.GeofeedURL, PopsURL: c.GeofeedPopsURL, Client: &http.Client{Timeout: 60 * time.Second}},
		StarlinkMetrics: jobs.SourceConfig{URL: c.MetricsURL, Client: &http.Client{Timeout: 60 * time.Second}},
		Satellites:      jobs.SourceConfig{URL: c.SatellitesURL, Client: &http.Client{Timeout: 60 * time.Second}},
		Alerts:          jobs.AlertConfig{WebhookURL: c.AlertWebhookURL, Client: &http.Client{Timeout: 10 * time.Second}},
	})
	client, err := river.NewClient[pgx.Tx](riverpgxv5.New(pool), &river.Config{
		Queues:       map[string]river.QueueConfig{river.QueueDefault: {MaxWorkers: c.Concurrency}},
		Workers:      workers,
		PeriodicJobs: jobs.PeriodicJobs(c.SnapshotInterval),
		Logger:       logger,
	})
	if err != nil {
		return fmt.Errorf("river client: %w", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		pingCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := pool.Ping(pingCtx); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
	health := &http.Server{Addr: c.HealthListen, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	go func() {
		if err := health.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("health server", "err", err)
		}
	}()

	if err := client.Start(ctx); err != nil {
		return fmt.Errorf("river start: %w", err)
	}
	logger.Info("worker started", "version", version, "publicDataDir", c.PublicDataDir)
	<-ctx.Done()
	stopCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	_ = health.Shutdown(stopCtx)
	return client.Stop(stopCtx)
}
