package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/statelite/statelite/server/internal/starlinkmetrics"
)

type StarlinkMetric struct {
	PublishedAt time.Time
	starlinkmetrics.Country
}

func (s *Store) SaveStarlinkMetric(ctx context.Context, country string, publishedAt time.Time, m starlinkmetrics.Country) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO starlink_metric (country, published_at,
			latency_p20_ms, latency_p50_ms, latency_p80_ms,
			download_p20_mbps, download_p50_mbps, download_p80_mbps,
			upload_p20_mbps, upload_p50_mbps, upload_p80_mbps)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
		ON CONFLICT (country, published_at) DO NOTHING`,
		country, publishedAt,
		m.LatencyMs.P20, m.LatencyMs.P50, m.LatencyMs.P80,
		m.DownloadMbps.P20, m.DownloadMbps.P50, m.DownloadMbps.P80,
		m.UploadMbps.P20, m.UploadMbps.P50, m.UploadMbps.P80)
	if err != nil {
		return fmt.Errorf("save starlink metric: %w", err)
	}
	return nil
}

// LatestStarlinkMetric returns nil when nothing has been published for the country yet.
func (s *Store) LatestStarlinkMetric(ctx context.Context, country string) (*StarlinkMetric, error) {
	var m StarlinkMetric
	err := s.pool.QueryRow(ctx, `
		SELECT published_at,
			latency_p20_ms, latency_p50_ms, latency_p80_ms,
			download_p20_mbps, download_p50_mbps, download_p80_mbps,
			upload_p20_mbps, upload_p50_mbps, upload_p80_mbps
		FROM starlink_metric WHERE country = $1 ORDER BY published_at DESC LIMIT 1`, country).Scan(
		&m.PublishedAt,
		&m.LatencyMs.P20, &m.LatencyMs.P50, &m.LatencyMs.P80,
		&m.DownloadMbps.P20, &m.DownloadMbps.P50, &m.DownloadMbps.P80,
		&m.UploadMbps.P20, &m.UploadMbps.P50, &m.UploadMbps.P80)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("latest starlink metric: %w", err)
	}
	return &m, nil
}
