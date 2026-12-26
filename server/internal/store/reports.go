package store

import (
	"context"
	"time"
)

func (s *Store) CreateReport(ctx context.Context, threadID, commentID *int64, accountID, reason string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO content_report (thread_id, comment_id, account_id, reason) VALUES ($1, $2, $3, $4)`,
		threadID, commentID, accountID, reason)
	return err
}

type ReportRow struct {
	ID            int64
	ThreadID      int64
	CommentID     *int64
	ReporterEmail *string
	Reason        string
	CreatedAt     time.Time
	ResolvedAt    *time.Time
	ThreadTitle   string
	Snippet       string
	AuthorEmail   *string
	TargetHidden  bool
}

func (s *Store) Reports(ctx context.Context, open bool, limit int) ([]ReportRow, error) {
	rows, err := s.pool.Query(ctx, `
SELECT r.id, coalesce(r.thread_id, c.thread_id), r.comment_id, ra.email, r.reason, r.created_at, r.resolved_at, t.title,
	left(coalesce(c.body, t.body), 280),
	CASE WHEN r.comment_id IS NULL THEN ta.email ELSE ca.email END,
	CASE WHEN r.comment_id IS NULL THEN t.hidden_at IS NOT NULL ELSE c.hidden_at IS NOT NULL END
FROM content_report r
LEFT JOIN comment c ON c.id = r.comment_id
JOIN thread t ON t.id = coalesce(r.thread_id, c.thread_id)
LEFT JOIN account ra ON ra.id = r.account_id
LEFT JOIN account ca ON ca.id = c.account_id
LEFT JOIN account ta ON ta.id = t.account_id
WHERE (r.resolved_at IS NULL) = $1
ORDER BY r.id DESC LIMIT $2`, open, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ReportRow{}
	for rows.Next() {
		var r ReportRow
		if err := rows.Scan(&r.ID, &r.ThreadID, &r.CommentID, &r.ReporterEmail, &r.Reason, &r.CreatedAt, &r.ResolvedAt, &r.ThreadTitle,
			&r.Snippet, &r.AuthorEmail, &r.TargetHidden); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) ResolveReport(ctx context.Context, id int64) error {
	tag, err := s.pool.Exec(ctx, `UPDATE content_report SET resolved_at = coalesce(resolved_at, now()) WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

type AdminStats struct {
	OpenReports, OpenSeriesRequests                        int
	Threads, ThreadsHidden, ThreadsLocked, ThreadsNew7Days int
	Comments, CommentsHidden, CommentsNew7Days             int
	Accounts, AccountsBanned, AccountsNew7Days             int
	Daily                                                  []DayActivity
}

type DayActivity struct {
	Date                       time.Time
	Threads, Comments, Reports int
}

func (s *Store) AdminStats(ctx context.Context) (AdminStats, error) {
	var st AdminStats
	err := s.pool.QueryRow(ctx, `
WITH t AS (
	SELECT count(*) AS total, count(*) FILTER (WHERE t.hidden_at IS NOT NULL) AS hidden, count(*) FILTER (WHERE t.locked) AS locked,
		count(*) FILTER (WHERE t.created_at > now() - interval '7 days') AS recent
	FROM thread t JOIN session s ON s.id = t.session_id WHERE s.status <> 'deleted'
), c AS (
	SELECT count(*) AS total, count(*) FILTER (WHERE hidden_at IS NOT NULL) AS hidden,
		count(*) FILTER (WHERE created_at > now() - interval '7 days') AS recent
	FROM comment
), a AS (
	SELECT count(*) AS total, count(*) FILTER (WHERE banned_at IS NOT NULL) AS banned,
		count(*) FILTER (WHERE created_at > now() - interval '7 days') AS recent
	FROM account
)
SELECT (SELECT count(*) FROM content_report WHERE resolved_at IS NULL), (SELECT count(*) FROM series_request WHERE status = 'pending'),
	t.total, t.hidden, t.locked, t.recent, c.total, c.hidden, c.recent, a.total, a.banned, a.recent
FROM t, c, a`).Scan(&st.OpenReports, &st.OpenSeriesRequests, &st.Threads, &st.ThreadsHidden, &st.ThreadsLocked, &st.ThreadsNew7Days,
		&st.Comments, &st.CommentsHidden, &st.CommentsNew7Days, &st.Accounts, &st.AccountsBanned, &st.AccountsNew7Days)
	if err != nil {
		return st, err
	}
	rows, err := s.pool.Query(ctx, `
WITH days AS (
	SELECT generate_series((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 13, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, interval '1 day')::date AS day
), t AS (
	SELECT (t.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, count(*) AS n
	FROM thread t JOIN session s ON s.id = t.session_id
	WHERE s.status <> 'deleted' AND t.created_at > now() - interval '15 days' GROUP BY 1
), c AS (
	SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, count(*) AS n FROM comment WHERE created_at > now() - interval '15 days' GROUP BY 1
), r AS (
	SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, count(*) AS n FROM content_report WHERE created_at > now() - interval '15 days' GROUP BY 1
)
SELECT days.day, coalesce(t.n, 0), coalesce(c.n, 0), coalesce(r.n, 0)
FROM days LEFT JOIN t USING (day) LEFT JOIN c USING (day) LEFT JOIN r USING (day)
ORDER BY days.day`)
	if err != nil {
		return st, err
	}
	defer rows.Close()
	for rows.Next() {
		var d DayActivity
		if err := rows.Scan(&d.Date, &d.Threads, &d.Comments, &d.Reports); err != nil {
			return st, err
		}
		st.Daily = append(st.Daily, d)
	}
	return st, rows.Err()
}
