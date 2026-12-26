package jobs

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/riverqueue/river"

	"github.com/statelite/statelite/server/internal/aggregate"
	"github.com/statelite/statelite/server/internal/satcatalog"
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

const satelliteCatalogFile = "starlink-satellites.json"

// CelesTrak looks for new elements once every 2 hours, refuses a second download of the same update with a 403
// and blocks addresses that keep asking. Its guidance is to check the age of the local copy before downloading,
// so a restart does not fetch again, and one attempt per run means an error waits for the next run.
const (
	satelliteCatalogInterval = 12 * time.Hour
	satelliteCatalogMinAge   = 2 * time.Hour
)

type SatelliteCatalogArgs struct{}

func (SatelliteCatalogArgs) Kind() string { return "satellite_catalog" }

func (SatelliteCatalogArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: 1} }

type SatelliteCatalogWorker struct {
	river.WorkerDefaults[SatelliteCatalogArgs]
	deps Deps
}

func (w *SatelliteCatalogWorker) Work(ctx context.Context, _ *river.Job[SatelliteCatalogArgs]) error {
	src := w.deps.Satellites
	if src.URL == "" {
		return nil
	}
	dir := w.deps.Snapshots.Dir
	if info, err := os.Stat(filepath.Join(dir, satelliteCatalogFile)); err == nil && time.Since(info.ModTime()) < satelliteCatalogMinAge {
		return nil
	}
	elements, err := satcatalog.Fetch(ctx, src.Client, src.URL)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("snapshot dir: %w", err)
	}
	catalog := satcatalog.Catalog{FetchedAt: time.Now().UTC(), MinElevationDeg: satcatalog.MinElevationDeg, Elements: elements}
	if err := w.deps.Snapshots.writeJSON(satelliteCatalogFile, catalog); err != nil {
		return err
	}
	w.deps.Logger.Info("satellite catalog published", "satellites", len(elements.NoradCatID))
	return nil
}
