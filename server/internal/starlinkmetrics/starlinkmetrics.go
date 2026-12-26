package starlinkmetrics

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"time"

	"github.com/statelite/statelite/server/internal/fetch"
)

// Range holds one metric as Starlink publishes it. Percentiles rank users by performance, so P80 is the better end
// of every metric: the lowest latency and the highest speeds.
type Range struct {
	P20 float64
	P50 float64
	P80 float64
}

type Country struct {
	LatencyMs    Range
	DownloadMbps Range
	UploadMbps   Range
}

type File struct {
	PublishedAt time.Time
	Countries   map[string]Country
}

type countryJSON struct {
	LatencyP20  *float64 `json:"latency_p20"`
	LatencyP50  *float64 `json:"latency_p50"`
	LatencyP80  *float64 `json:"latency_p80"`
	DownloadP20 *float64 `json:"download_p20"`
	DownloadP50 *float64 `json:"download_p50"`
	DownloadP80 *float64 `json:"download_p80"`
	UploadP20   *float64 `json:"upload_p20"`
	UploadP50   *float64 `json:"upload_p50"`
	UploadP80   *float64 `json:"upload_p80"`
}

// Fetch returns nil when the file has not changed since the given time. The file carries no date of its own, so
// the Last-Modified header is its publication time.
func Fetch(ctx context.Context, client *http.Client, url string, since time.Time) (*File, error) {
	res, err := fetch.Get(ctx, client, url, "statelite-metrics/1", since)
	if err != nil {
		return nil, err
	}
	if res.NotModified {
		return nil, nil
	}
	if res.LastModified.IsZero() {
		return nil, fmt.Errorf("get %s: no Last-Modified header", url)
	}
	countries, err := Parse(res.Body)
	if err != nil {
		return nil, err
	}
	return &File{PublishedAt: res.LastModified, Countries: countries}, nil
}

// Parse keys the result by the ISO 3166-1 alpha-3 codes of the file and drops countries with an incomplete entry.
func Parse(raw []byte) (map[string]Country, error) {
	var doc struct {
		Admin0 map[string]countryJSON `json:"admin0Metrics"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, fmt.Errorf("parse starlink metrics: %w", err)
	}
	countries := make(map[string]Country, len(doc.Admin0))
	for code, c := range doc.Admin0 {
		latency, okLatency := newRange(c.LatencyP20, c.LatencyP50, c.LatencyP80)
		download, okDownload := newRange(c.DownloadP20, c.DownloadP50, c.DownloadP80)
		upload, okUpload := newRange(c.UploadP20, c.UploadP50, c.UploadP80)
		if okLatency && okDownload && okUpload {
			countries[code] = Country{LatencyMs: latency, DownloadMbps: download, UploadMbps: upload}
		}
	}
	if len(countries) == 0 {
		return nil, fmt.Errorf("parse starlink metrics: no complete country entry")
	}
	return countries, nil
}

func newRange(p20, p50, p80 *float64) (Range, bool) {
	for _, v := range []*float64{p20, p50, p80} {
		if v == nil || math.IsNaN(*v) || math.IsInf(*v, 0) || *v <= 0 {
			return Range{}, false
		}
	}
	return Range{P20: *p20, P50: *p50, P80: *p80}, true
}
