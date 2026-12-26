package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

type SeriesRequest struct {
	ID           int64
	AccountEmail string
	Reason       string
	Status       string
	TestsLeft    int
	CreatedAt    time.Time
	DecidedAt    *time.Time
}

const seriesQuery = `
SELECT r.id, a.email, r.reason, r.status, r.tests_left, r.created_at, r.decided_at
FROM series_request r JOIN account a ON a.id = r.account_id`

func (r *SeriesRequest) targets() []any {
	return []any{&r.ID, &r.AccountEmail, &r.Reason, &r.Status, &r.TestsLeft, &r.CreatedAt, &r.DecidedAt}
}

// LatestSeriesRequest returns ErrNotFound when the account never asked.
func (s *Store) LatestSeriesRequest(ctx context.Context, accountID string) (*SeriesRequest, error) {
	r := &SeriesRequest{}
	err := s.pool.QueryRow(ctx, seriesQuery+` WHERE r.account_id = $1 ORDER BY r.id DESC LIMIT 1`, accountID).Scan(r.targets()...)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return r, err
}

// CreateSeriesRequest returns ErrConflict while an earlier request still waits for an answer.
func (s *Store) CreateSeriesRequest(ctx context.Context, accountID, reason string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO series_request (account_id, reason) VALUES ($1, $2)`, accountID, reason)
	if isUniqueViolation(err) {
		return ErrConflict
	}
	return err
}

func (s *Store) SeriesRequests(ctx context.Context, pending bool, limit int) ([]SeriesRequest, error) {
	rows, err := s.pool.Query(ctx, seriesQuery+` WHERE (r.status = 'pending') = $1 ORDER BY r.id DESC LIMIT $2`, pending, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SeriesRequest
	for rows.Next() {
		var r SeriesRequest
		if err := rows.Scan(r.targets()...); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) DecideSeriesRequest(ctx context.Context, id int64, approve bool, tests int) error {
	tag, err := s.pool.Exec(ctx, `
UPDATE series_request SET status = CASE WHEN $2 THEN 'approved' ELSE 'denied' END, tests_left = CASE WHEN $2 THEN $3::int ELSE 0 END, decided_at = now()
WHERE id = $1 AND status = 'pending'`, id, approve, tests)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// UseSeriesTest takes one test from the account's latest approved request. ErrNotFound means none is left.
func (s *Store) UseSeriesTest(ctx context.Context, accountID string) error {
	tag, err := s.pool.Exec(ctx, `
UPDATE series_request SET tests_left = tests_left - 1
WHERE id = (SELECT max(id) FROM series_request WHERE account_id = $1) AND status = 'approved' AND tests_left > 0`, accountID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
