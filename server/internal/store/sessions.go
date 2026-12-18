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
	if _, err := tx.Exec(ctx, `DELETE FROM thread WHERE session_id IN (`+ids+`)`, args...); err != nil {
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
