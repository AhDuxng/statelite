package store

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5"
)

type RefSample struct {
	NodeID      string
	Target      string
	At          time.Time
	Sent        int
	Received    int
	RttMinMs    *float64
	RttMedianMs *float64
}

type NodeHealth struct {
	ID            string
	Enabled       bool
	LastSeenAt    *time.Time
	LastHeartbeat json.RawMessage
}

type Alert struct {
	ID       int64
	Kind     string
	Subject  string
	Detail   json.RawMessage
	OpenedAt time.Time
}

func (s *Store) InsertRefSamples(ctx context.Context, samples []RefSample) error {
	if len(samples) == 0 {
		return nil
	}
	batch := &pgx.Batch{}
	for _, r := range samples {
		batch.Queue(`INSERT INTO node_ref_sample (node_id, target, at, sent, received, rtt_min_ms, rtt_median_ms)
			VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
			r.NodeID, r.Target, r.At, r.Sent, r.Received, r.RttMinMs, r.RttMedianMs)
	}
	return s.pool.SendBatch(ctx, batch).Close()
}

func (s *Store) RefSamplesSince(ctx context.Context, since time.Time) ([]RefSample, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT node_id, target, at, sent, received, rtt_min_ms::float8, rtt_median_ms::float8
		FROM node_ref_sample WHERE at >= $1 ORDER BY node_id, target, at`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []RefSample
	for rows.Next() {
		var r RefSample
		if err := rows.Scan(&r.NodeID, &r.Target, &r.At, &r.Sent, &r.Received, &r.RttMinMs, &r.RttMedianMs); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) PurgeRefSamples(ctx context.Context, before time.Time) (int64, error) {
	tag, err := s.pool.Exec(ctx, `DELETE FROM node_ref_sample WHERE at < $1`, before)
	return tag.RowsAffected(), err
}

func (s *Store) NodeHealth(ctx context.Context) ([]NodeHealth, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, enabled, last_seen_at, last_heartbeat FROM node ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []NodeHealth
	for rows.Next() {
		var n NodeHealth
		if err := rows.Scan(&n.ID, &n.Enabled, &n.LastSeenAt, &n.LastHeartbeat); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *Store) OpenAlerts(ctx context.Context) ([]Alert, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, kind, subject, detail, opened_at FROM alert WHERE resolved_at IS NULL ORDER BY opened_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Alert
	for rows.Next() {
		var a Alert
		if err := rows.Scan(&a.ID, &a.Kind, &a.Subject, &a.Detail, &a.OpenedAt); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *Store) OpenAlert(ctx context.Context, kind, subject string, detail json.RawMessage) (bool, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO alert (kind, subject, detail) VALUES ($1, $2, $3)
		ON CONFLICT (kind, subject) WHERE resolved_at IS NULL DO NOTHING`, kind, subject, detail)
	return tag.RowsAffected() == 1, err
}

func (s *Store) ResolveAlert(ctx context.Context, id int64) error {
	_, err := s.pool.Exec(ctx, `UPDATE alert SET resolved_at = now() WHERE id = $1 AND resolved_at IS NULL`, id)
	return err
}
