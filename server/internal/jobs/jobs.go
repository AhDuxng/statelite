package jobs

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/statelite/statelite/server/internal/aggregate"
	"github.com/statelite/statelite/server/internal/compute"
	"github.com/statelite/statelite/server/internal/geofeed"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/store"
)

type ComputeResultArgs struct {
	SessionID string `json:"sessionId"`
}

func (ComputeResultArgs) Kind() string { return "compute_result" }

type AggregateArgs struct{}

func (AggregateArgs) Kind() string { return "aggregate" }

func (AggregateArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{UniqueOpts: river.UniqueOpts{ByPeriod: time.Minute}}
}

// AggregateSoon runs at the next minute boundary, which is also its unique key: every change made
// within one minute shares a single run that starts after all of them. Scheduling inside the minute
// would let a change land after a run that already holds that minute's key and wait for the periodic job.
func AggregateSoon(now time.Time) *river.InsertOpts {
	return &river.InsertOpts{ScheduledAt: now.Truncate(time.Minute).Add(time.Minute), UniqueOpts: river.UniqueOpts{ByPeriod: time.Minute}}
}

type GeofeedRefreshArgs struct{}

func (GeofeedRefreshArgs) Kind() string { return "geofeed_refresh" }

type ExpireSessionsArgs struct{}

func (ExpireSessionsArgs) Kind() string { return "expire_sessions" }

type Deps struct {
	Store           *store.Store
	Logger          *slog.Logger
	Snapshots       *SnapshotWriter
	Geofeed         GeofeedConfig
	StarlinkMetrics SourceConfig
	Satellites      SourceConfig
	Location        *time.Location
	Alerts          AlertConfig
}

type GeofeedConfig struct {
	FeedURL string
	PopsURL string
	Client  *http.Client
}

type ComputeResultWorker struct {
	river.WorkerDefaults[ComputeResultArgs]
	deps Deps
}

func (w *ComputeResultWorker) Work(ctx context.Context, job *river.Job[ComputeResultArgs]) error {
	sid := job.Args.SessionID
	blob, err := w.deps.Store.RawBlob(ctx, sid)
	if err != nil {
		return fmt.Errorf("load raw %s: %w", sid, err)
	}
	sp, err := protocol.DecodeSpool(blob)
	if err != nil {
		w.deps.Logger.Error("decode spool", "sessionId", sid, "err", err)
		return river.JobCancel(fmt.Errorf("decode spool %s: %w", sid, err))
	}
	start := time.Now()
	result := compute.Compute(sp)
	dropInvalidStreamQoE(&result)
	if err := w.deps.Store.SaveResult(ctx, sid, result); err != nil {
		return fmt.Errorf("save result %s: %w", sid, err)
	}
	w.deps.Logger.Info("session computed", "sessionId", sid, "flags", result.Flags, "fullTest", result.IsFullTest, "tookMs", time.Since(start).Milliseconds())
	if client, err := river.ClientFromContextSafely[pgx.Tx](ctx); err == nil {
		if _, err := client.Insert(ctx, AggregateArgs{}, AggregateSoon(time.Now())); err != nil {
			w.deps.Logger.Warn("schedule aggregate", "sessionId", sid, "err", err)
		}
	}
	return nil
}

// dropInvalidStreamQoE discards client-reported stream values that are negative or outside their columns: a stall
// count above smallint fails the insert and leaves the session uncomputed; a value above real is stored as Infinity.
func dropInvalidStreamQoE(r *compute.Result) {
	invalid := func(v *float64) bool { return v != nil && (*v < 0 || *v > math.MaxFloat32) }
	if invalid(r.StreamStartupMs) {
		r.StreamStartupMs = nil
	}
	if invalid(r.StreamStallMs) {
		r.StreamStallMs = nil
	}
	if r.StreamStalls != nil && (*r.StreamStalls < 0 || *r.StreamStalls > math.MaxInt16) {
		r.StreamStalls = nil
	}
}

type AggregateWorker struct {
	river.WorkerDefaults[AggregateArgs]
	deps Deps
}

func (w *AggregateWorker) Timeout(*river.Job[AggregateArgs]) time.Duration { return 10 * time.Minute }

func (w *AggregateWorker) Work(ctx context.Context, _ *river.Job[AggregateArgs]) error {
	now := time.Now().UTC()
	rows, err := w.deps.Store.StatRows(ctx, now.AddDate(0, 0, -730))
	if err != nil {
		return fmt.Errorf("stat rows: %w", err)
	}
	aggs := aggregate.Compute(rows, now)
	months := aggregate.Months(rows, w.deps.Location)
	if err := w.deps.Store.ReplaceAggregates(ctx, aggs, months, now); err != nil {
		return fmt.Errorf("save aggregates: %w", err)
	}
	if err := w.deps.Snapshots.Publish(ctx, aggs, now); err != nil {
		return fmt.Errorf("publish snapshots: %w", err)
	}
	w.deps.Logger.Info("aggregate done", "sessions", len(rows), "aggregates", len(aggs), "tookMs", time.Since(now).Milliseconds())
	return nil
}

type GeofeedRefreshWorker struct {
	river.WorkerDefaults[GeofeedRefreshArgs]
	deps Deps
}

func (w *GeofeedRefreshWorker) Work(ctx context.Context, _ *river.Job[GeofeedRefreshArgs]) error {
	if w.deps.Geofeed.FeedURL == "" {
		return nil
	}
	dl, err := geofeed.Fetch(ctx, w.deps.Geofeed.Client, w.deps.Geofeed.FeedURL, w.deps.Geofeed.PopsURL)
	if err != nil {
		return err
	}
	id, created, err := SaveGeofeed(ctx, w.deps.Store, dl)
	if err != nil {
		return err
	}
	w.deps.Logger.Info("geofeed refreshed", "snapshotId", id, "new", created)
	return nil
}

func SaveGeofeed(ctx context.Context, st *store.Store, dl *geofeed.Download) (int64, bool, error) {
	entries, err := geofeed.Parse(bytesReader(dl.Feed), bytesReader(dl.Pops))
	if err != nil {
		return 0, false, err
	}
	prefixes := make([]store.GeofeedPrefix, len(entries))
	for i, e := range entries {
		prefixes[i] = store.GeofeedPrefix{Prefix: e.Prefix, Country: e.Country, Region: e.Region, City: e.City, Pop: e.Pop}
	}
	return st.SaveGeofeed(ctx, dl.Feed, dl.Pops, dl.FeedSHA256, dl.PopsSHA256, prefixes)
}

const refSampleRetention = 30 * 24 * time.Hour

type ExpireSessionsWorker struct {
	river.WorkerDefaults[ExpireSessionsArgs]
	deps Deps
}

func (w *ExpireSessionsWorker) Work(ctx context.Context, _ *river.Job[ExpireSessionsArgs]) error {
	expired, err := w.deps.Store.ExpireIssued(ctx, 24*time.Hour)
	if err != nil {
		return err
	}
	purged, err := w.deps.Store.PurgeDead(ctx, 30*24*time.Hour)
	if err != nil {
		return err
	}
	refs, err := w.deps.Store.PurgeRefSamples(ctx, time.Now().Add(-refSampleRetention))
	if err != nil {
		return err
	}
	accountRows, err := w.deps.Store.PurgeAccountData(ctx)
	if err != nil {
		return err
	}
	w.deps.Logger.Info("expire sessions", "expired", expired, "purged", purged, "refSamplesPurged", refs, "accountRowsPurged", accountRows)
	return nil
}

func Register(workers *river.Workers, deps Deps) {
	river.AddWorker(workers, &ComputeResultWorker{deps: deps})
	river.AddWorker(workers, &AggregateWorker{deps: deps})
	river.AddWorker(workers, &GeofeedRefreshWorker{deps: deps})
	river.AddWorker(workers, &ExpireSessionsWorker{deps: deps})
	river.AddWorker(workers, &MonitorWorker{deps: deps})
	river.AddWorker(workers, &StarlinkMetricsWorker{deps: deps})
	river.AddWorker(workers, &SatelliteCatalogWorker{deps: deps})
}

func PeriodicJobs(snapshotInterval time.Duration) []*river.PeriodicJob {
	return []*river.PeriodicJob{
		river.NewPeriodicJob(river.PeriodicInterval(snapshotInterval), func() (river.JobArgs, *river.InsertOpts) { return AggregateArgs{}, nil }, &river.PeriodicJobOpts{RunOnStart: true}),
		river.NewPeriodicJob(river.PeriodicInterval(24*time.Hour), func() (river.JobArgs, *river.InsertOpts) { return GeofeedRefreshArgs{}, nil }, &river.PeriodicJobOpts{RunOnStart: true}),
		river.NewPeriodicJob(river.PeriodicInterval(time.Hour), func() (river.JobArgs, *river.InsertOpts) { return ExpireSessionsArgs{}, nil }, &river.PeriodicJobOpts{RunOnStart: true}),
		river.NewPeriodicJob(river.PeriodicInterval(time.Minute), func() (river.JobArgs, *river.InsertOpts) { return MonitorArgs{}, nil }, &river.PeriodicJobOpts{RunOnStart: true}),
		river.NewPeriodicJob(river.PeriodicInterval(24*time.Hour), func() (river.JobArgs, *river.InsertOpts) { return StarlinkMetricsArgs{}, nil }, &river.PeriodicJobOpts{RunOnStart: true}),
		river.NewPeriodicJob(river.PeriodicInterval(satelliteCatalogInterval), func() (river.JobArgs, *river.InsertOpts) { return SatelliteCatalogArgs{}, nil }, &river.PeriodicJobOpts{RunOnStart: true}),
	}
}
