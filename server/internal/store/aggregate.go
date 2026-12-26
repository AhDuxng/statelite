package store

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

type StatRow struct {
	SessionID       string
	ShareID         string
	DeviceID        string
	NetLabel        string
	ProvinceCode    *string
	CountryCode     *string
	GeofeedCountry  *string
	NodeID          string
	PurchaseChannel *string
	CreatedAt       time.Time
	DlMbps          *float64
	UlMbps          *float64
	RttIdleMs       *float64
	RttDlMs         *float64
	JitterMs        *float64
	DataUsedMb      *float64
}

// statQuery keeps gate 2 of docs/09 §1: complete tests without tab_hidden or client_cpu_bound.
const statQuery = `
		SELECT s.id, s.share_id, s.device_id, s.net_label::text, s.province_code, s.country_code, s.geofeed_country, s.node_id,
			coalesce(s.purchase_channel, d.purchase_channel), s.created_at,
			r.dl_mbps_steady, r.ul_mbps_steady, r.rtt_idle_p50, r.rtt_dl_p50, r.jitter_ms, r.data_used_mb
		FROM session s
		JOIN session_result r ON r.session_id = s.id
		JOIN device d ON d.id = s.device_id
		WHERE s.status = 'computed' AND r.is_full_test AND NOT (r.flags && ARRAY['tab_hidden', 'client_cpu_bound'])`

// StatRows returns the sessions of everyone that also pass gate 1 (Starlink). Test sessions never appear here.
func (s *Store) StatRows(ctx context.Context, since time.Time) ([]StatRow, error) {
	return s.statRows(ctx, statQuery+` AND s.net_label IN ('starlink_vn', 'starlink_roaming') AND s.created_at >= $1`, since)
}

// DeviceStatRows returns the sessions of one device, oldest first, for its owner to look at. It skips gate 1.
func (s *Store) DeviceStatRows(ctx context.Context, deviceID string) ([]StatRow, error) {
	return s.statRows(ctx, statQuery+` AND s.device_id = $1 ORDER BY s.created_at`, deviceID)
}

func (s *Store) statRows(ctx context.Context, query string, arg any) ([]StatRow, error) {
	rows, err := s.pool.Query(ctx, query, arg)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []StatRow
	for rows.Next() {
		var r StatRow
		if err := rows.Scan(&r.SessionID, &r.ShareID, &r.DeviceID, &r.NetLabel, &r.ProvinceCode, &r.CountryCode, &r.GeofeedCountry, &r.NodeID,
			&r.PurchaseChannel, &r.CreatedAt, &r.DlMbps, &r.UlMbps, &r.RttIdleMs, &r.RttDlMs, &r.JitterMs, &r.DataUsedMb); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

type Point struct {
	ShareID   string
	CreatedAt time.Time
	NodeID    string
	Lat       float64
	Lon       float64
	Country   string
	Province  *string
	DlMbps    *float64
	UlMbps    *float64
	RttIdleMs *float64
	PopRttMs  *float64
	AccessMs  *float64
}

func (s *Store) Points(ctx context.Context, since time.Time) ([]Point, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT s.share_id, s.created_at, s.node_id, ST_Y(s.location::geometry), ST_X(s.location::geometry),
			s.country_code, s.province_code, r.dl_mbps_steady, r.ul_mbps_steady, r.rtt_idle_p50, r.pop_rtt_ms, r.access_rtt_ms
		FROM session s JOIN session_result r ON r.session_id = s.id
		WHERE s.status = 'computed' AND s.net_label IN ('starlink_vn', 'starlink_roaming')
			AND r.is_full_test AND NOT (r.flags && ARRAY['tab_hidden', 'client_cpu_bound'])
			AND s.location IS NOT NULL AND NOT s.hide_point AND s.created_at >= $1
			AND (s.loc_accuracy_m <= 200 OR s.loc_source = 'pin')
			AND s.country_code IS NOT NULL AND s.country_code = s.geofeed_country
		ORDER BY s.created_at`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Point
	for rows.Next() {
		var p Point
		if err := rows.Scan(&p.ShareID, &p.CreatedAt, &p.NodeID, &p.Lat, &p.Lon, &p.Country, &p.Province, &p.DlMbps, &p.UlMbps, &p.RttIdleMs, &p.PopRttMs, &p.AccessMs); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

type Aggregate struct {
	Code        string
	WindowDays  int
	Metric      string
	NDevices    int
	NSessions   int
	P10         *float64
	P50         *float64
	P90         *float64
	CI95Lo      *float64
	CI95Hi      *float64
	TopNodeID   *string
	PeriodStart time.Time
	PeriodEnd   time.Time
}

type MonthAggregate struct {
	Period    string
	Code      string
	Metric    string
	NDevices  int
	NSessions int
	P50       *float64
}

func (s *Store) ReplaceAggregates(ctx context.Context, aggs []Aggregate, months []MonthAggregate, computedAt time.Time) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := tx.Exec(ctx, `DELETE FROM aggregate_province`); err != nil {
		return err
	}
	rows := make([][]any, len(aggs))
	for i, a := range aggs {
		rows[i] = []any{a.Code, a.WindowDays, a.Metric, a.NDevices, a.NSessions, a.P10, a.P50, a.P90, a.CI95Lo, a.CI95Hi, a.TopNodeID, a.PeriodStart, a.PeriodEnd, computedAt}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"aggregate_province"},
		[]string{"province_code", "window_days", "metric", "n_devices", "n_sessions", "p10", "p50", "p90", "ci95_lo", "ci95_hi", "top_node_id", "period_start", "period_end", "computed_at"},
		pgx.CopyFromRows(rows)); err != nil {
		return fmt.Errorf("copy aggregates: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM aggregate_month`); err != nil {
		return err
	}
	mrows := make([][]any, len(months))
	for i, m := range months {
		mrows[i] = []any{m.Period, m.Code, m.Metric, m.NDevices, m.NSessions, m.P50, computedAt}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"aggregate_month"},
		[]string{"period", "province_code", "metric", "n_devices", "n_sessions", "p50", "computed_at"}, pgx.CopyFromRows(mrows)); err != nil {
		return fmt.Errorf("copy months: %w", err)
	}
	return tx.Commit(ctx)
}

func (s *Store) MonthAggregates(ctx context.Context) ([]MonthAggregate, error) {
	rows, err := s.pool.Query(ctx, `SELECT period, province_code, metric, n_devices, n_sessions, p50 FROM aggregate_month ORDER BY period`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []MonthAggregate
	for rows.Next() {
		var m MonthAggregate
		if err := rows.Scan(&m.Period, &m.Code, &m.Metric, &m.NDevices, &m.NSessions, &m.P50); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

type ProvinceShape struct {
	Code     string
	Slug     string
	NameVi   string
	NameEn   string
	Geometry json.RawMessage
	Center   [2]float64
	BBox     [4]float64
}

func (s *Store) ProvinceShapes(ctx context.Context, tolerance float64) ([]ProvinceShape, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT code, slug, name_vi, name_en,
			ST_AsGeoJSON(ST_Multi(ST_SimplifyPreserveTopology(geom, $1)), 4)::text,
			ST_X(ST_PointOnSurface(geom)), ST_Y(ST_PointOnSurface(geom)),
			ST_XMin(geom), ST_YMin(geom), ST_XMax(geom), ST_YMax(geom)
		FROM province ORDER BY code`, tolerance)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ProvinceShape
	for rows.Next() {
		var p ProvinceShape
		var geom string
		if err := rows.Scan(&p.Code, &p.Slug, &p.NameVi, &p.NameEn, &geom, &p.Center[0], &p.Center[1], &p.BBox[0], &p.BBox[1], &p.BBox[2], &p.BBox[3]); err != nil {
			return nil, err
		}
		p.Geometry = json.RawMessage(geom)
		out = append(out, p)
	}
	return out, rows.Err()
}

type CountryShape struct {
	ISO2     string
	NameVi   string
	NameEn   string
	Geometry json.RawMessage
	Center   [2]float64
	BBox     [4]float64
}

func (s *Store) CountryShapes(ctx context.Context, tolerance float64, withGeometry bool) ([]CountryShape, error) {
	geomExpr := `'null'`
	if withGeometry {
		geomExpr = `ST_AsGeoJSON(ST_Multi(ST_MakeValid(ST_SimplifyPreserveTopology(geom::geometry, $1))), 3)::text`
	}
	rows, err := s.pool.Query(ctx, `
		SELECT iso2, name_vi, name_en, `+geomExpr+` || '',
			ST_X(ST_PointOnSurface(geom::geometry)), ST_Y(ST_PointOnSurface(geom::geometry)),
			ST_XMin(geom::geometry), ST_YMin(geom::geometry), ST_XMax(geom::geometry), ST_YMax(geom::geometry)
		FROM country WHERE $1::float8 >= 0 ORDER BY iso2`, tolerance)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []CountryShape
	for rows.Next() {
		var c CountryShape
		var geom string
		if err := rows.Scan(&c.ISO2, &c.NameVi, &c.NameEn, &geom, &c.Center[0], &c.Center[1], &c.BBox[0], &c.BBox[1], &c.BBox[2], &c.BBox[3]); err != nil {
			return nil, err
		}
		c.Geometry = json.RawMessage(geom)
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) ImportCountry(ctx context.Context, iso2, nameVi, nameEn string, geometry json.RawMessage, source string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO country (iso2, name_vi, name_en, geom, source)
		VALUES ($1, $2, $3, ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($4), 4326)))::geography, $5)
		ON CONFLICT (iso2) DO UPDATE SET name_vi = EXCLUDED.name_vi, name_en = EXCLUDED.name_en, geom = EXCLUDED.geom, source = EXCLUDED.source`,
		iso2, nameVi, nameEn, string(geometry), source)
	return err
}

func (s *Store) ImportProvince(ctx context.Context, code, nameVi, nameEn, slug string, geometry json.RawMessage, source string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO province (code, name_vi, name_en, slug, geom, source)
		VALUES ($1, $2, $3, $4, ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($5), 4326))), $6)
		ON CONFLICT (code) DO UPDATE SET name_vi = EXCLUDED.name_vi, name_en = EXCLUDED.name_en, slug = EXCLUDED.slug,
			geom = EXCLUDED.geom, source = EXCLUDED.source, imported_at = now()`,
		code, nameVi, nameEn, slug, string(geometry), source)
	return err
}

// MergeIslands adds Vietnam's land inside the Hoàng Sa / Trường Sa boxes (from the Natural Earth
// Vietnam-viewpoint country polygon) to Đà Nẵng and Khánh Hòa, so sessions there get a province.
func (s *Store) MergeIslands(ctx context.Context, provinceCode string, west, south, east, north float64) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE province p SET geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Union(p.geom, islands.g)), 3))
		FROM (
			SELECT ST_Intersection(c.geom::geometry, ST_MakeEnvelope($2, $3, $4, $5, 4326)) AS g
			FROM country c WHERE c.iso2 = 'VN'
		) islands
		WHERE p.code = $1 AND NOT ST_IsEmpty(islands.g)`, provinceCode, west, south, east, north)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("no island land found for province %s (import countries first)", provinceCode)
	}
	return nil
}

func (s *Store) Provinces(ctx context.Context) (map[string][2]string, error) {
	return s.names(ctx, `SELECT code, name_vi, name_en FROM province`)
}

func (s *Store) Countries(ctx context.Context) (map[string][2]string, error) {
	return s.names(ctx, `SELECT iso2, name_vi, name_en FROM country`)
}

func (s *Store) names(ctx context.Context, query string) (map[string][2]string, error) {
	rows, err := s.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string][2]string{}
	for rows.Next() {
		var code, vi, en string
		if err := rows.Scan(&code, &vi, &en); err != nil {
			return nil, err
		}
		out[code] = [2]string{vi, en}
	}
	return out, rows.Err()
}
