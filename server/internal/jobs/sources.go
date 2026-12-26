package jobs

import (
	"context"
	"net/http"
	"time"

	"github.com/riverqueue/river"

	"github.com/statelite/statelite/server/internal/aggregate"
	"github.com/statelite/statelite/server/internal/starlinkmetrics"
)

// SourceConfig names one outside file a job downloads. An empty URL turns the job off.
type SourceConfig struct {
	URL    string
	Client *http.Client
}

// vietnamISO3 is Vietnam's key in Starlink's metrics file, which uses ISO 3166-1 alpha-3 codes.
const vietnamISO3 = "VNM"

type StarlinkMetricsArgs struct{}

func (StarlinkMetricsArgs) Kind() string { return "starlink_metrics" }

func (StarlinkMetricsArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: 3} }

type StarlinkMetricsWorker struct {
	river.WorkerDefaults[StarlinkMetricsArgs]
	deps Deps
}

func (w *StarlinkMetricsWorker) Work(ctx context.Context, _ *river.Job[StarlinkMetricsArgs]) error {
	src := w.deps.StarlinkMetrics
	if src.URL == "" {
		return nil
	}
	latest, err := w.deps.Store.LatestStarlinkMetric(ctx, aggregate.CountryVN)
	if err != nil {
		return err
	}
	var since time.Time
	if latest != nil {
		since = latest.PublishedAt
	}
	file, err := starlinkmetrics.Fetch(ctx, src.Client, src.URL, since)
	if err != nil {
		return err
	}
	if file == nil {
		return nil
	}
	vietnam, ok := file.Countries[vietnamISO3]
	if !ok {
		w.deps.Logger.Warn("starlink metrics have no Vietnam entry", "publishedAt", file.PublishedAt)
		return nil
	}
	if err := w.deps.Store.SaveStarlinkMetric(ctx, aggregate.CountryVN, file.PublishedAt, vietnam); err != nil {
		return err
	}
	w.deps.Logger.Info("starlink metrics stored", "publishedAt", file.PublishedAt)
	return nil
}
