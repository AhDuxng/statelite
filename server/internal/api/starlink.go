package api

import (
	"net/http"
	"time"

	"github.com/statelite/statelite/server/internal/aggregate"
	"github.com/statelite/statelite/server/internal/starlinkmetrics"
)

type percentileRangeJSON struct {
	P20 float64 `json:"p20"`
	P50 float64 `json:"p50"`
	P80 float64 `json:"p80"`
}

type starlinkMetricJSON struct {
	PublishedAt  time.Time           `json:"publishedAt"`
	LatencyMs    percentileRangeJSON `json:"latencyMs"`
	DownloadMbps percentileRangeJSON `json:"downloadMbps"`
	UploadMbps   percentileRangeJSON `json:"uploadMbps"`
}

func (s *Server) handleStarlinkMetrics(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	m, err := s.store.LatestStarlinkMetric(ctx, aggregate.CountryVN)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var latest *starlinkMetricJSON
	if m != nil {
		latest = &starlinkMetricJSON{
			PublishedAt: m.PublishedAt, LatencyMs: percentileRange(m.LatencyMs),
			DownloadMbps: percentileRange(m.DownloadMbps), UploadMbps: percentileRange(m.UploadMbps),
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"country": aggregate.CountryVN, "latest": latest})
}

func percentileRange(r starlinkmetrics.Range) percentileRangeJSON {
	return percentileRangeJSON{P20: r.P20, P50: r.P50, P80: r.P80}
}
