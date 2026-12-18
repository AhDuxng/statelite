package store

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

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
