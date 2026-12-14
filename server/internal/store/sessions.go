package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/netip"
	"time"

	"github.com/jackc/pgx/v5"
)

type NewSession struct {
	ID                string
	DeviceID          string
	NodeID            string
	Mode              string
	NetLabel          string
	GeofeedPrefix     *netip.Prefix
	GeofeedSnapshotID *int64
	GeofeedCountry    *string
	ASN               *int
	Pop               *string
	IPFamily          int
	Params            json.RawMessage
	ProtocolVersion   int
	EngineVersion     string
	Client            json.RawMessage
	ConsentVersion    string
	ShareID           string
}

func (s *Store) CreateSession(ctx context.Context, n NewSession) error {
	var snapshot any
	if n.GeofeedSnapshotID != nil && *n.GeofeedSnapshotID > 0 {
		snapshot = *n.GeofeedSnapshotID
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO session (id, device_id, node_id, mode, net_label, geofeed_prefix, geofeed_snapshot_id, geofeed_country,
			asn, pop, ip_family, params, protocol_version, engine_version, client, consent_version, share_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
		n.ID, n.DeviceID, n.NodeID, n.Mode, n.NetLabel, n.GeofeedPrefix, snapshot, n.GeofeedCountry,
		n.ASN, n.Pop, n.IPFamily, n.Params, n.ProtocolVersion, n.EngineVersion, n.Client, n.ConsentVersion, n.ShareID)
	return err
}

type SessionContext struct {
	Lat             *float64
	Lon             *float64
	AccuracyM       *float64
	LocSource       *string
	ConnectionType  *string
	PurchaseChannel *string
}

func (s *Store) SetContext(ctx context.Context, sessionID, deviceID string, c SessionContext) error {
	tag, err := s.pool.Exec(ctx, `
		WITH pt AS (
			SELECT CASE WHEN $3::float8 IS NULL OR $4::float8 IS NULL THEN NULL
				ELSE ST_SetSRID(ST_MakePoint($4::float8, $3::float8), 4326) END AS g
		)
		UPDATE session SET
			location = CASE WHEN pt.g IS NULL THEN session.location ELSE pt.g::geography END,
			loc_accuracy_m = CASE WHEN pt.g IS NULL THEN session.loc_accuracy_m ELSE $5::real END,
			loc_source = CASE WHEN pt.g IS NULL THEN session.loc_source ELSE $6::loc_source END,
			province_code = CASE WHEN pt.g IS NULL THEN session.province_code
				ELSE (SELECT p.code FROM province p WHERE ST_Covers(p.geom, pt.g) LIMIT 1) END,
			country_code = CASE WHEN pt.g IS NULL THEN session.country_code
				ELSE (SELECT c.iso2 FROM country c WHERE ST_Covers(c.geom, pt.g::geography) LIMIT 1) END,
			connection_type = coalesce($7, session.connection_type),
			purchase_channel = coalesce($8, session.purchase_channel)
		FROM pt
		WHERE session.id = $1 AND session.device_id = $2 AND session.status <> 'deleted'`,
		sessionID, deviceID, c.Lat, c.Lon, c.AccuracyM, c.LocSource, c.ConnectionType, c.PurchaseChannel)
	if err != nil {
		return fmt.Errorf("set context: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

var ErrUnknownProvince = errors.New("unknown province")

// SetProvince records a province chosen by hand instead of a point. The province table holds only
// Vietnamese provinces, so the session's country becomes VN.
func (s *Store) SetProvince(ctx context.Context, sessionID, deviceID, code string) error {
	var known bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM province WHERE code = $1)`, code).Scan(&known); err != nil {
		return fmt.Errorf("check province: %w", err)
	}
	if !known {
		return ErrUnknownProvince
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE session SET location = NULL, loc_accuracy_m = NULL, loc_source = 'province', province_code = $3, country_code = 'VN'
		WHERE id = $1 AND device_id = $2 AND status <> 'deleted'`, sessionID, deviceID, code)
	if err != nil {
		return fmt.Errorf("set province: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// PinCountryConflict reports whether the point lies inside a country other than the session's geofeed
// country. A point at sea, or a session without a geofeed country, is never a conflict.
func (s *Store) PinCountryConflict(ctx context.Context, sessionID, deviceID string, lat, lon float64) (bool, error) {
	var conflict bool
	err := s.pool.QueryRow(ctx, `
		SELECT coalesce((SELECT c.iso2 FROM country c
			WHERE ST_Covers(c.geom, ST_SetSRID(ST_MakePoint($4::float8, $3::float8), 4326)::geography) LIMIT 1) <> s.geofeed_country, false)
		FROM session s
		WHERE s.id = $1 AND s.device_id = $2 AND s.status <> 'deleted'`, sessionID, deviceID, lat, lon).Scan(&conflict)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("pin country: %w", err)
	}
	return conflict, nil
}

type SessionView struct {
	ID              string
	DeviceID        string
	ShareID         string
	Status          string
	CreatedAt       time.Time
	NodeID          string
	NodeName        string
	NodeCity        *string
	Mode            string
	NetLabel        string
	ProvinceCode    *string
	ProvinceNameVi  *string
	ProvinceNameEn  *string
	CountryCode     *string
	GeofeedCountry  *string
	Lat             *float64
	Lon             *float64
	LocAccuracyM    *float64
	LocSource       *string
	ConnectionType  *string
	PurchaseChannel *string
	Client          json.RawMessage
	EngineVersion   string
	HidePoint       bool
	Pop             *string
	Result          *ResultRow
}

type ResultRow struct {
	CalcVersion        int
	CcAlgo             *string
	IsFullTest         bool
	Flags              []string
	DlMbpsMean         *float64
	DlMbpsSteady       *float64
	DlMbpsP10          *float64
	DlMbpsP90          *float64
	UlMbpsMean         *float64
	UlMbpsSteady       *float64
	UlMbpsP10          *float64
	UlMbpsP90          *float64
	RttIdleMin         *float64
	RttIdleP50         *float64
	RttIdleP95         *float64
	RttDlP50           *float64
	RttDlP95           *float64
	RttDlMean          *float64
	RttUlP50           *float64
	RttUlP95           *float64
	RttUlMean          *float64
	BufferDelayPctDl   *float64
	BufferDelayPctUl   *float64
	JitterMs           *float64
	PdvMs              *float64
	ProbeLossPct       *float64
	LossIdlePct        *float64
	LossDlPct          *float64
	LossUlPct          *float64
	LossDownPct        *float64
	LossUpPct          *float64
	PopRttMs           *float64
	AccessRttMs        *float64
	TCPEfficiencyPctDl *float64
	DlStreamsUsed      *int
	UlStreamsUsed      *int
	BrowseMsMedian     *float64
	StreamStartupMs    *float64
	StreamStalls       *int
	StreamStallMs      *float64
	StreamMaxLevel     *string
	StreamNativeHls    *bool
	DataUsedMb         *float64
	Series             json.RawMessage
}

const resultColumns = `r.calc_version, r.cc_algo, r.is_full_test, r.flags,
	r.dl_mbps_mean, r.dl_mbps_steady, r.dl_mbps_p10, r.dl_mbps_p90,
	r.ul_mbps_mean, r.ul_mbps_steady, r.ul_mbps_p10, r.ul_mbps_p90,
	r.rtt_idle_min, r.rtt_idle_p50, r.rtt_idle_p95, r.rtt_dl_p50, r.rtt_dl_p95, r.rtt_dl_mean,
	r.rtt_ul_p50, r.rtt_ul_p95, r.rtt_ul_mean, r.buffer_delay_pct_dl, r.buffer_delay_pct_ul,
	r.jitter_ms, r.pdv_ms, r.probe_loss_pct, r.tcp_efficiency_pct_dl, r.dl_streams_used, r.ul_streams_used,
	r.browse_ms_median, r.stream_startup_ms, r.stream_stalls, r.stream_stall_ms, r.stream_max_level,
	r.stream_native_hls, r.data_used_mb,
	r.loss_idle_pct, r.loss_dl_pct, r.loss_ul_pct, r.loss_down_pct, r.loss_up_pct, r.pop_rtt_ms, r.access_rtt_ms`

func (r *ResultRow) scanTargets() []any {
	return []any{&r.CalcVersion, &r.CcAlgo, &r.IsFullTest, &r.Flags,
		&r.DlMbpsMean, &r.DlMbpsSteady, &r.DlMbpsP10, &r.DlMbpsP90,
		&r.UlMbpsMean, &r.UlMbpsSteady, &r.UlMbpsP10, &r.UlMbpsP90,
		&r.RttIdleMin, &r.RttIdleP50, &r.RttIdleP95, &r.RttDlP50, &r.RttDlP95, &r.RttDlMean,
		&r.RttUlP50, &r.RttUlP95, &r.RttUlMean, &r.BufferDelayPctDl, &r.BufferDelayPctUl,
		&r.JitterMs, &r.PdvMs, &r.ProbeLossPct, &r.TCPEfficiencyPctDl, &r.DlStreamsUsed, &r.UlStreamsUsed,
		&r.BrowseMsMedian, &r.StreamStartupMs, &r.StreamStalls, &r.StreamStallMs, &r.StreamMaxLevel,
		&r.StreamNativeHls, &r.DataUsedMb,
		&r.LossIdlePct, &r.LossDlPct, &r.LossUlPct, &r.LossDownPct, &r.LossUpPct, &r.PopRttMs, &r.AccessRttMs}
}

const viewQuery = `
	SELECT s.id, s.device_id, s.share_id, s.status::text, s.created_at, s.node_id, n.name, n.city, s.mode, s.net_label::text,
		s.province_code, p.name_vi, p.name_en, s.country_code, s.geofeed_country,
		ST_Y(s.location::geometry), ST_X(s.location::geometry), s.loc_accuracy_m, s.loc_source::text,
		s.connection_type, s.purchase_channel, s.client, s.engine_version, s.hide_point, s.pop,
		r.session_id IS NOT NULL, ` + resultColumns + `, coalesce(r.series, 'null'::jsonb)
	FROM session s
	JOIN node n ON n.id = s.node_id
	LEFT JOIN province p ON p.code = s.province_code
	LEFT JOIN session_result r ON r.session_id = s.id`

func scanView(row pgx.Row, withSeries bool) (*SessionView, error) {
	v := &SessionView{}
	var hasResult bool
	var series json.RawMessage
	res := &ResultRow{}
	targets := []any{&v.ID, &v.DeviceID, &v.ShareID, &v.Status, &v.CreatedAt, &v.NodeID, &v.NodeName, &v.NodeCity, &v.Mode, &v.NetLabel,
		&v.ProvinceCode, &v.ProvinceNameVi, &v.ProvinceNameEn, &v.CountryCode, &v.GeofeedCountry,
		&v.Lat, &v.Lon, &v.LocAccuracyM, &v.LocSource, &v.ConnectionType, &v.PurchaseChannel, &v.Client, &v.EngineVersion, &v.HidePoint, &v.Pop,
		&hasResult}
	nullRes := nullableResult{}
	targets = append(targets, nullRes.targets()...)
	targets = append(targets, &series)
	if err := row.Scan(targets...); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if hasResult {
		nullRes.into(res)
		if withSeries {
			res.Series = series
		}
		v.Result = res
	}
	return v, nil
}

type nullableResult struct {
	calcVersion *int
	isFullTest  *bool
	flags       []string
	r           ResultRow
}

func (n *nullableResult) targets() []any {
	t := n.r.scanTargets()
	t[0] = &n.calcVersion
	t[2] = &n.isFullTest
	t[3] = &n.flags
	return t
}

func (n *nullableResult) into(r *ResultRow) {
	*r = n.r
	if n.calcVersion != nil {
		r.CalcVersion = *n.calcVersion
	}
	if n.isFullTest != nil {
		r.IsFullTest = *n.isFullTest
	}
	r.Flags = n.flags
	if r.Flags == nil {
		r.Flags = []string{}
	}
}

func (s *Store) GetSession(ctx context.Context, id string) (*SessionView, error) {
	return scanView(s.pool.QueryRow(ctx, viewQuery+` WHERE s.id = $1 AND s.status <> 'deleted'`, id), true)
}

func (s *Store) GetSessionByShare(ctx context.Context, shareID string) (*SessionView, error) {
	return scanView(s.pool.QueryRow(ctx, viewQuery+` WHERE s.share_id = $1 AND s.status <> 'deleted'`, shareID), true)
}

func (s *Store) SetHidePoint(ctx context.Context, sessionID, deviceID string, hide bool) error {
	tag, err := s.pool.Exec(ctx, `UPDATE session SET hide_point = $3 WHERE id = $1 AND device_id = $2 AND status <> 'deleted'`, sessionID, deviceID, hide)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func deleteSessionsTx(ctx context.Context, tx pgx.Tx, where string, args ...any) (int64, error) {
	ids := `SELECT id FROM session WHERE status <> 'deleted' AND ` + where
	if _, err := tx.Exec(ctx, `DELETE FROM session_raw WHERE session_id IN (`+ids+`)`, args...); err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM session_result WHERE session_id IN (`+ids+`)`, args...); err != nil {
		return 0, err
	}
	tag, err := tx.Exec(ctx, `UPDATE session SET status = 'deleted', deleted_at = now(), location = NULL, loc_accuracy_m = NULL
		WHERE status <> 'deleted' AND `+where, args...)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

func (s *Store) DeleteSession(ctx context.Context, sessionID, deviceID string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	n, err := deleteSessionsTx(ctx, tx, `id = $1 AND device_id = $2`, sessionID, deviceID)
	if err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return tx.Commit(ctx)
}

func (s *Store) DeleteDevice(ctx context.Context, deviceID string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := deleteSessionsTx(ctx, tx, `device_id = $1`, deviceID); err != nil {
		return fmt.Errorf("delete device sessions: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE device SET deleted_at = now(), purchase_channel = NULL WHERE id = $1`, deviceID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

type HistoryCursor struct {
	CreatedAt time.Time
	ID        string
}

func (s *Store) History(ctx context.Context, deviceID string, since *time.Time, cursor *HistoryCursor, limit int) ([]SessionView, error) {
	q := viewQuery + ` WHERE s.device_id = $1 AND s.status <> 'deleted' AND ($2::timestamptz IS NULL OR s.created_at >= $2)`
	args := []any{deviceID, since}
	if cursor != nil {
		q += ` AND (s.created_at, s.id) < ($3, $4)`
		args = append(args, cursor.CreatedAt, cursor.ID)
	}
	q += fmt.Sprintf(` ORDER BY s.created_at DESC, s.id DESC LIMIT %d`, limit)
	rows, err := s.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SessionView
	for rows.Next() {
		v, err := scanView(rows, false)
		if err != nil {
			return nil, err
		}
		out = append(out, *v)
	}
	return out, rows.Err()
}

func (s *Store) Usage(ctx context.Context, deviceID string, from, to time.Time) (float64, int, error) {
	var mb float64
	var n int
	err := s.pool.QueryRow(ctx, `
		SELECT coalesce(sum(r.data_used_mb), 0)::float8, count(*)::int
		FROM session s JOIN session_result r ON r.session_id = s.id
		WHERE s.device_id = $1 AND s.created_at >= $2 AND s.created_at < $3 AND s.status = 'computed'`, deviceID, from, to).Scan(&mb, &n)
	return mb, n, err
}

type RawInfo struct {
	NodeID string
	Status string
}

func (s *Store) SessionForIngest(ctx context.Context, sid string) (RawInfo, []byte, error) {
	var info RawInfo
	var existing []byte
	err := s.pool.QueryRow(ctx, `SELECT s.node_id, s.status::text, r.sha256 FROM session s LEFT JOIN session_raw r ON r.session_id = s.id WHERE s.id = $1`, sid).Scan(&info.NodeID, &info.Status, &existing)
	if errors.Is(err, pgx.ErrNoRows) {
		return info, nil, ErrNotFound
	}
	return info, existing, err
}

// IngestRaw stores the raw blob and enqueues the compute job in the same transaction, so a
// stored blob always has a pending job and a 2xx to the node implies both are durable.
func (s *Store) IngestRaw(ctx context.Context, sid, nodeID string, sum, blob []byte, format int, enqueue func(context.Context, pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := tx.Exec(ctx, `INSERT INTO session_raw (session_id, node_id, sha256, size_bytes, format_version, blob) VALUES ($1, $2, $3, $4, $5, $6)`,
		sid, nodeID, sum, len(blob), format, blob); err != nil {
		return fmt.Errorf("insert raw: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE session SET status = 'uploaded', uploaded_at = now() WHERE id = $1 AND status IN ('issued', 'expired')`, sid); err != nil {
		return fmt.Errorf("mark uploaded: %w", err)
	}
	if err := enqueue(ctx, tx); err != nil {
		return fmt.Errorf("enqueue compute: %w", err)
	}
	return tx.Commit(ctx)
}

func (s *Store) RawBlob(ctx context.Context, sid string) ([]byte, error) {
	var blob []byte
	err := s.pool.QueryRow(ctx, `SELECT blob FROM session_raw WHERE session_id = $1`, sid).Scan(&blob)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return blob, err
}
