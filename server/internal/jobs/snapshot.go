package jobs

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"

	"github.com/statelite/statelite/server/internal/aggregate"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/store"
)

type SnapshotWriter struct {
	Store         *store.Store
	Dir           string
	PointDateOnly bool
	EngineVersion string
	Cities        []City
}

type City struct {
	NameVi string  `json:"nameVi"`
	NameEn string  `json:"nameEn"`
	ISO2   string  `json:"iso2"`
	Lat    float64 `json:"lat"`
	Lon    float64 `json:"lon"`
}

type quantiles struct {
	P10       float64 `json:"p10"`
	P50       float64 `json:"p50"`
	P90       float64 `json:"p90"`
	NDevices  int     `json:"nDevices"`
	NSessions int     `json:"nSessions"`
}

type windowStats struct {
	NDevices  int        `json:"nDevices"`
	NSessions int        `json:"nSessions"`
	Dl        *quantiles `json:"dl"`
	Ul        *quantiles `json:"ul"`
	Rtt       *quantiles `json:"rtt"`
}

func (w *SnapshotWriter) Publish(ctx context.Context, aggs []store.Aggregate, now time.Time) error {
	if err := os.MkdirAll(w.Dir, 0o755); err != nil {
		return fmt.Errorf("snapshot dir: %w", err)
	}
	index := indexAggregates(aggs)
	points, err := w.Store.Points(ctx, now.AddDate(0, 0, -730))
	if err != nil {
		return fmt.Errorf("points: %w", err)
	}
	if err := w.writeJSON("points.geojson", w.pointsGeoJSON(points)); err != nil {
		return err
	}
	provinces, err := w.Store.ProvinceShapes(ctx, 0.005)
	if err != nil {
		return fmt.Errorf("province shapes: %w", err)
	}
	if err := w.writeJSON("provinces.json", provincesGeoJSON(provinces, index)); err != nil {
		return err
	}
	countries, err := w.Store.CountryShapes(ctx, 0, false)
	if err != nil {
		return fmt.Errorf("country shapes: %w", err)
	}
	if err := w.writeJSON("countries.json", countriesJSON(countries, index)); err != nil {
		return err
	}
	if err := w.writeJSON("search-index.json", searchIndex(countries, provinces, w.Cities)); err != nil {
		return err
	}
	return w.writeJSON("meta.json", map[string]any{
		"computedAt":    now.UTC().Format(time.RFC3339),
		"calcVersion":   protocol.CalcVersion,
		"engineVersion": w.EngineVersion,
		"nPoints":       len(points),
	})
}

type aggKey struct {
	code   string
	window int
	metric string
}

func indexAggregates(aggs []store.Aggregate) map[aggKey]store.Aggregate {
	out := make(map[aggKey]store.Aggregate, len(aggs))
	for _, a := range aggs {
		out[aggKey{a.Code, a.WindowDays, a.Metric}] = a
	}
	return out
}

func q(a store.Aggregate) *quantiles {
	if a.P50 == nil || a.P10 == nil || a.P90 == nil {
		return nil
	}
	return &quantiles{P10: *a.P10, P50: *a.P50, P90: *a.P90, NDevices: a.NDevices, NSessions: a.NSessions}
}

func statsFor(index map[aggKey]store.Aggregate, code string, window int) windowStats {
	dl := index[aggKey{code, window, "dl_mbps"}]
	return windowStats{NDevices: dl.NDevices, NSessions: dl.NSessions, Dl: q(dl), Ul: q(index[aggKey{code, window, "ul_mbps"}]), Rtt: q(index[aggKey{code, window, "rtt_idle_ms"}])}
}

func (w *SnapshotWriter) pointsGeoJSON(points []store.Point) map[string]any {
	features := make([]map[string]any, 0, len(points))
	for _, p := range points {
		t := p.CreatedAt.UTC().Format(time.RFC3339)
		if w.PointDateOnly {
			t = p.CreatedAt.In(vnLocation()).Format("2006-01-02")
		}
		features = append(features, map[string]any{
			"type":     "Feature",
			"geometry": map[string]any{"type": "Point", "coordinates": []float64{round(p.Lon, 5), round(p.Lat, 5)}},
			"properties": map[string]any{
				"s": p.ShareID, "t": t, "n": p.NodeID, "dl": p.DlMbps, "ul": p.UlMbps, "rtt": p.RttIdleMs, "c": p.Country, "p": p.Province,
				"pop": p.PopRttMs, "acc": p.AccessMs,
			},
		})
	}
	return map[string]any{"type": "FeatureCollection", "features": features}
}

func provincesGeoJSON(shapes []store.ProvinceShape, index map[aggKey]store.Aggregate) map[string]any {
	features := make([]map[string]any, 0, len(shapes))
	for _, s := range shapes {
		windows := map[string]windowStats{}
		for _, win := range aggregate.Windows {
			windows[strconv.Itoa(win)] = statsFor(index, s.Code, win)
		}
		features = append(features, map[string]any{
			"type":     "Feature",
			"geometry": s.Geometry,
			"properties": map[string]any{
				"code": s.Code, "slug": s.Slug, "nameVi": s.NameVi, "nameEn": s.NameEn,
				"center": []float64{round(s.Center[0], 4), round(s.Center[1], 4)},
				"bbox":   roundBox(s.BBox), "windows": windows,
			},
		})
	}
	return map[string]any{"type": "FeatureCollection", "features": features}
}

func countriesJSON(shapes []store.CountryShape, index map[aggKey]store.Aggregate) map[string]any {
	list := make([]map[string]any, 0)
	for _, c := range shapes {
		ws := statsFor(index, c.ISO2, 730)
		if ws.NSessions == 0 && c.ISO2 != aggregate.CountryVN {
			continue
		}
		entry := map[string]any{
			"iso2": c.ISO2, "nameVi": c.NameVi, "nameEn": c.NameEn, "nDevices": ws.NDevices, "nSessions": ws.NSessions,
			"dl": ws.Dl, "ul": ws.Ul, "rtt": ws.Rtt, "bbox": roundBox(c.BBox),
			"center": []float64{round(c.Center[0], 4), round(c.Center[1], 4)}, "topNodeId": index[aggKey{c.ISO2, 730, "dl_mbps"}].TopNodeID,
		}
		list = append(list, entry)
	}
	sort.Slice(list, func(i, j int) bool { return list[i]["nDevices"].(int) > list[j]["nDevices"].(int) })
	return map[string]any{"countries": list}
}

func searchIndex(countries []store.CountryShape, provinces []store.ProvinceShape, cities []City) map[string]any {
	entries := make([]map[string]any, 0, len(countries)+len(provinces)+len(cities))
	for _, c := range countries {
		entries = append(entries, map[string]any{"k": "country", "nameVi": c.NameVi, "nameEn": c.NameEn, "q": searchKey(c.NameVi, c.NameEn, c.ISO2),
			"lat": round(c.Center[1], 4), "lon": round(c.Center[0], 4), "bbox": roundBox(c.BBox), "iso2": c.ISO2})
	}
	for _, p := range provinces {
		entries = append(entries, map[string]any{"k": "province", "nameVi": p.NameVi, "nameEn": p.NameEn, "q": searchKey(p.NameVi, p.NameEn),
			"lat": round(p.Center[1], 4), "lon": round(p.Center[0], 4), "bbox": roundBox(p.BBox), "slug": p.Slug, "iso2": "VN"})
	}
	for _, c := range cities {
		entries = append(entries, map[string]any{"k": "city", "nameVi": c.NameVi, "nameEn": c.NameEn, "q": searchKey(c.NameVi, c.NameEn),
			"lat": c.Lat, "lon": c.Lon, "iso2": c.ISO2})
	}
	return map[string]any{"entries": entries}
}

func searchKey(names ...string) string {
	seen := map[string]bool{}
	var parts []string
	for _, n := range names {
		k := Fold(n)
		if k != "" && !seen[k] {
			seen[k] = true
			parts = append(parts, k)
		}
	}
	return strings.Join(parts, " | ")
}

func Fold(s string) string {
	s = strings.NewReplacer("đ", "d", "Đ", "d").Replace(s)
	var b strings.Builder
	for _, r := range norm.NFD.String(s) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(unicode.ToLower(r))
	}
	return strings.TrimSpace(b.String())
}

// writeJSON writes to a temp file and renames it so the web server never serves a partial file.
func (w *SnapshotWriter) writeJSON(name string, v any) error {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return fmt.Errorf("encode %s: %w", name, err)
	}
	tmp, err := os.CreateTemp(w.Dir, "."+name+"-*")
	if err != nil {
		return fmt.Errorf("temp %s: %w", name, err)
	}
	if _, err := io.Copy(tmp, &buf); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return fmt.Errorf("write %s: %w", name, err)
	}
	if err := tmp.Chmod(0o644); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	return os.Rename(tmp.Name(), filepath.Join(w.Dir, name))
}

func round(v float64, digits int) float64 {
	p, _ := strconv.ParseFloat(strconv.FormatFloat(v, 'f', digits, 64), 64)
	return p
}

func roundBox(b [4]float64) []float64 {
	return []float64{round(b[0], 4), round(b[1], 4), round(b[2], 4), round(b[3], 4)}
}

func vnLocation() *time.Location {
	loc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		return time.FixedZone("ICT", 7*3600)
	}
	return loc
}

func bytesReader(b []byte) io.Reader { return bytes.NewReader(b) }
