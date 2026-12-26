package store

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/netip"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrNotFound = errors.New("not found")

type Store struct {
	pool *pgxpool.Pool
}

func New(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

func (s *Store) Pool() *pgxpool.Pool { return s.pool }

func Open(ctx context.Context, dsn string, maxConns int32) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, fmt.Errorf("parse DATABASE_URL: %w", err)
	}
	cfg.MaxConns = maxConns
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("connect db: %w", err)
	}
	return pool, nil
}

func HashSecret(secret []byte) []byte {
	sum := sha256.Sum256(secret)
	return sum[:]
}

// DeviceSecretHash returns the device's secret hash and the device its sessions belong to: itself,
// or the device it was merged into.
func (s *Store) DeviceSecretHash(ctx context.Context, id string) ([]byte, string, error) {
	var hash []byte
	var owner string
	err := s.pool.QueryRow(ctx, `
SELECT d.secret_hash, coalesce(d.merged_into, d.id)::text
FROM device d LEFT JOIN device m ON m.id = d.merged_into
WHERE d.id = $1 AND d.deleted_at IS NULL AND m.deleted_at IS NULL`, id).Scan(&hash, &owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", ErrNotFound
	}
	return hash, owner, err
}

// MergeDevices makes every device in from count as into: their sessions move to into, and their
// cookies resolve to into from then on. It returns the device they now count as and the number of
// sessions moved.
func (s *Store) MergeDevices(ctx context.Context, into string, from []string) (string, int64, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var root string
	err = tx.QueryRow(ctx, `SELECT coalesce(merged_into, id)::text FROM device WHERE id = $1 AND deleted_at IS NULL`, into).Scan(&root)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, fmt.Errorf("device %s: %w", into, ErrNotFound)
	}
	if err != nil {
		return "", 0, err
	}
	var moved int64
	for _, id := range from {
		if id == root {
			continue
		}
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM device WHERE id = $1)`, id).Scan(&exists); err != nil {
			return "", 0, err
		}
		if !exists {
			return "", 0, fmt.Errorf("device %s: %w", id, ErrNotFound)
		}
		tag, err := tx.Exec(ctx, `UPDATE session SET device_id = $1 WHERE device_id = $2`, root, id)
		if err != nil {
			return "", 0, fmt.Errorf("move sessions of %s: %w", id, err)
		}
		moved += tag.RowsAffected()
		if _, err := tx.Exec(ctx, `UPDATE device SET merged_into = $1 WHERE (id = $2 OR merged_into = $2) AND id <> $1`, root, id); err != nil {
			return "", 0, fmt.Errorf("merge %s: %w", id, err)
		}
	}
	return root, moved, tx.Commit(ctx)
}

func (s *Store) CreateDevice(ctx context.Context, id string, secretHash []byte) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO device (id, secret_hash) VALUES ($1, $2)`, id, secretHash)
	return err
}

func (s *Store) TouchDevice(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `UPDATE device SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval '1 hour'`, id)
	return err
}

func (s *Store) SetPurchaseChannel(ctx context.Context, deviceID, channel string) error {
	_, err := s.pool.Exec(ctx, `UPDATE device SET purchase_channel = $2 WHERE id = $1`, deviceID, channel)
	return err
}

type Node struct {
	ID          string
	Name        string
	City        *string
	Region      string
	PublicHost  string
	Lat         *float64
	Lon         *float64
	MaxSessions int
	Enabled     bool
	LastSeenAt  *time.Time
	ActiveSlots int
}

// SlotHold is how long a requested session keeps its slot on a node while no raw data has arrived.
const SlotHold = 120 * time.Second

const nodeColumns = `n.id, n.name, n.city, n.region, n.public_host, n.lat, n.lon, n.max_sessions, n.enabled, n.last_seen_at,
	(SELECT count(*) FROM session s WHERE s.node_id = n.id AND s.status = 'issued' AND s.created_at > now() - $1::interval
		AND s.id <> ALL($2::uuid[]))::int`

func scanNode(row pgx.Row) (Node, error) {
	var n Node
	err := row.Scan(&n.ID, &n.Name, &n.City, &n.Region, &n.PublicHost, &n.Lat, &n.Lon, &n.MaxSessions, &n.Enabled, &n.LastSeenAt, &n.ActiveSlots)
	return n, err
}

// ListNodes counts the taken slots of each node, leaving out the sessions in ignored.
func (s *Store) ListNodes(ctx context.Context, ignored []string) ([]Node, error) {
	if ignored == nil {
		ignored = []string{}
	}
	rows, err := s.pool.Query(ctx, `SELECT `+nodeColumns+` FROM node n ORDER BY n.id`, SlotHold.String(), ignored)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Node
	for rows.Next() {
		n, err := scanNode(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *Store) UpsertNode(ctx context.Context, n Node, keyHash []byte) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO node (id, name, city, region, public_host, lat, lon, api_key_hash, max_sessions, enabled)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city, region = EXCLUDED.region,
			public_host = EXCLUDED.public_host, lat = EXCLUDED.lat, lon = EXCLUDED.lon,
			api_key_hash = EXCLUDED.api_key_hash, max_sessions = EXCLUDED.max_sessions, enabled = EXCLUDED.enabled`,
		n.ID, n.Name, n.City, n.Region, n.PublicHost, n.Lat, n.Lon, keyHash, n.MaxSessions, n.Enabled)
	return err
}

func (s *Store) NodeKeyHash(ctx context.Context, id string) ([]byte, error) {
	var hash []byte
	err := s.pool.QueryRow(ctx, `SELECT api_key_hash FROM node WHERE id = $1`, id).Scan(&hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return hash, err
}

func (s *Store) RecordHeartbeat(ctx context.Context, id string, payload json.RawMessage) error {
	_, err := s.pool.Exec(ctx, `UPDATE node SET last_heartbeat = $2, last_seen_at = now() WHERE id = $1`, id, payload)
	return err
}

type GeofeedPrefix struct {
	Prefix  netip.Prefix
	Country string
	Region  string
	City    string
	Pop     string
}

func (s *Store) LatestGeofeed(ctx context.Context) (int64, []GeofeedPrefix, error) {
	var id int64
	err := s.pool.QueryRow(ctx, `SELECT id FROM geofeed_snapshot ORDER BY fetched_at DESC LIMIT 1`).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, nil
	}
	if err != nil {
		return 0, nil, err
	}
	rows, err := s.pool.Query(ctx, `SELECT prefix, country, coalesce(region, ''), coalesce(city, ''), coalesce(pop, '') FROM geofeed_prefix WHERE snapshot_id = $1`, id)
	if err != nil {
		return 0, nil, err
	}
	defer rows.Close()
	var out []GeofeedPrefix
	for rows.Next() {
		var p GeofeedPrefix
		if err := rows.Scan(&p.Prefix, &p.Country, &p.Region, &p.City, &p.Pop); err != nil {
			return 0, nil, err
		}
		out = append(out, p)
	}
	return id, out, rows.Err()
}

func (s *Store) SaveGeofeed(ctx context.Context, feed, pops []byte, feedSum, popsSum [32]byte, prefixes []GeofeedPrefix) (int64, bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, false, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	var id int64
	err = tx.QueryRow(ctx, `
		INSERT INTO geofeed_snapshot (fetched_at, feed_sha256, pops_sha256, feed_csv, pops_csv)
		VALUES (now(), $1, $2, $3, $4)
		ON CONFLICT (feed_sha256, pops_sha256) DO NOTHING RETURNING id`, feedSum[:], popsSum[:], feed, pops).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		_, err = tx.Exec(ctx, `UPDATE geofeed_snapshot SET fetched_at = now() WHERE feed_sha256 = $1 AND pops_sha256 = $2`, feedSum[:], popsSum[:])
		if err != nil {
			return 0, false, err
		}
		return 0, false, tx.Commit(ctx)
	}
	if err != nil {
		return 0, false, err
	}
	rows := make([][]any, len(prefixes))
	for i, p := range prefixes {
		rows[i] = []any{id, p.Prefix, p.Country, nullable(p.Region), nullable(p.City), nullable(p.Pop)}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"geofeed_prefix"}, []string{"snapshot_id", "prefix", "country", "region", "city", "pop"}, pgx.CopyFromRows(dedupe(rows))); err != nil {
		return 0, false, fmt.Errorf("copy prefixes: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM geofeed_snapshot WHERE id NOT IN (SELECT id FROM geofeed_snapshot ORDER BY fetched_at DESC LIMIT 30)`); err != nil {
		return 0, false, err
	}
	return id, true, tx.Commit(ctx)
}

func dedupe(rows [][]any) [][]any {
	seen := map[netip.Prefix]bool{}
	out := rows[:0]
	for _, r := range rows {
		p := r[1].(netip.Prefix)
		if seen[p] {
			continue
		}
		seen[p] = true
		out = append(out, r)
	}
	return out
}

func nullable(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
