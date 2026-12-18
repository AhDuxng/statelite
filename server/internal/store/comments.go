package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

type CommentRow struct {
	ID          int64
	ThreadID    int64
	ThreadTitle string
	AccountID   *string
	AuthorEmail *string
	Body        string
	Anonymous   bool
	HiddenAt    *time.Time
	CreatedAt   time.Time
	EditedAt    *time.Time
}

const commentSelect = `
SELECT c.id, c.thread_id, t.title, c.account_id::text, a.email, c.body, c.anonymous, c.hidden_at, c.created_at, c.edited_at
FROM comment c JOIN thread t ON t.id = c.thread_id LEFT JOIN account a ON a.id = c.account_id`

func scanComments(rows pgx.Rows) ([]CommentRow, error) {
	defer rows.Close()
	out := []CommentRow{}
	for rows.Next() {
		var c CommentRow
		if err := rows.Scan(&c.ID, &c.ThreadID, &c.ThreadTitle, &c.AccountID, &c.AuthorEmail, &c.Body, &c.Anonymous, &c.HiddenAt, &c.CreatedAt, &c.EditedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) Comments(ctx context.Context, threadID int64, includeHidden bool) ([]CommentRow, error) {
	rows, err := s.pool.Query(ctx, commentSelect+` WHERE c.thread_id = $1 AND ($2 OR c.hidden_at IS NULL) ORDER BY c.id`, threadID, includeHidden)
	if err != nil {
		return nil, err
	}
	return scanComments(rows)
}

func (s *Store) RecentComments(ctx context.Context, onlyHidden bool, limit int) ([]CommentRow, error) {
	rows, err := s.pool.Query(ctx, commentSelect+` WHERE NOT $1 OR c.hidden_at IS NOT NULL ORDER BY c.id DESC LIMIT $2`, onlyHidden, limit)
	if err != nil {
		return nil, err
	}
	return scanComments(rows)
}

func (s *Store) GetComment(ctx context.Context, id int64) (*CommentRow, error) {
	rows, err := s.pool.Query(ctx, commentSelect+` WHERE c.id = $1`, id)
	if err != nil {
		return nil, err
	}
	list, err := scanComments(rows)
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, ErrNotFound
	}
	return &list[0], nil
}

func (s *Store) CreateComment(ctx context.Context, threadID int64, accountID, body string, anonymous bool) (int64, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO comment (thread_id, account_id, body, anonymous) VALUES ($1, $2, $3, $4) RETURNING id`,
		threadID, accountID, body, anonymous).Scan(&id); err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `UPDATE thread SET last_activity_at = now() WHERE id = $1`, threadID); err != nil {
		return 0, err
	}
	return id, tx.Commit(ctx)
}

func (s *Store) UpdateComment(ctx context.Context, id int64, body *string, anonymous *bool, hidden *bool) error {
	tag, err := s.pool.Exec(ctx, `
UPDATE comment SET
	body = coalesce($2, body),
	edited_at = CASE WHEN $2::text IS NOT NULL AND $2 <> body THEN now() ELSE edited_at END,
	anonymous = coalesce($3, anonymous),
	hidden_at = CASE WHEN $4::boolean IS NULL THEN hidden_at WHEN $4 THEN coalesce(hidden_at, now()) END
WHERE id = $1`, id, body, anonymous, hidden)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteComment(ctx context.Context, id int64) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM comment WHERE id = $1`, id)
	return err
}
