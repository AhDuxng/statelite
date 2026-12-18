package store

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type ThreadRow struct {
	ID             int64
	SessionID      string
	AccountID      *string
	AuthorEmail    *string
	Title          string
	Body           string
	Labels         []string
	Anonymous      bool
	Status         string
	Locked         bool
	HiddenAt       *time.Time
	CommentCount   int
	CreatedAt      time.Time
	UpdatedAt      time.Time
	LastActivityAt time.Time

	ShareID        string
	TestedAt       time.Time
	ProvinceCode   *string
	ProvinceNameVi *string
	ProvinceNameEn *string
	CountryCode    *string
	NodeID         string
	NodeName       string
	Pop            *string
	DlMbps         *float64
	UlMbps         *float64
	RttIdleMs      *float64
	RttLoadedDlMs  *float64
	RttLoadedUlMs  *float64
	JitterMs       *float64
	PdvMs          *float64
	LossIdlePct    *float64
	PopRttMs       *float64
	AccessRttMs    *float64
	Flags          []string
	CalcVersion    *int
}

const threadSelect = `
SELECT t.id, t.session_id::text, t.account_id::text, a.email, t.title, t.body, t.labels, t.anonymous, t.status, t.locked, t.hidden_at,
	(SELECT count(*) FROM comment c WHERE c.thread_id = t.id AND c.hidden_at IS NULL),
	t.created_at, t.updated_at, t.last_activity_at,
	s.share_id, s.created_at, s.province_code, p.name_vi, p.name_en, s.country_code, s.node_id, n.name, s.pop,
	r.dl_mbps_steady, r.ul_mbps_steady, r.rtt_idle_p50, r.rtt_dl_p50, r.rtt_ul_p50, r.jitter_ms, r.pdv_ms, r.loss_idle_pct,
	r.pop_rtt_ms, r.access_rtt_ms, coalesce(r.flags, '{}'), r.calc_version
FROM thread t
JOIN session s ON s.id = t.session_id
JOIN node n ON n.id = s.node_id
LEFT JOIN province p ON p.code = s.province_code
LEFT JOIN session_result r ON r.session_id = s.id
LEFT JOIN account a ON a.id = t.account_id`

func scanThread(row pgx.Row) (*ThreadRow, error) {
	t := &ThreadRow{}
	err := row.Scan(&t.ID, &t.SessionID, &t.AccountID, &t.AuthorEmail, &t.Title, &t.Body, &t.Labels, &t.Anonymous, &t.Status, &t.Locked, &t.HiddenAt,
		&t.CommentCount, &t.CreatedAt, &t.UpdatedAt, &t.LastActivityAt,
		&t.ShareID, &t.TestedAt, &t.ProvinceCode, &t.ProvinceNameVi, &t.ProvinceNameEn, &t.CountryCode, &t.NodeID, &t.NodeName, &t.Pop,
		&t.DlMbps, &t.UlMbps, &t.RttIdleMs, &t.RttLoadedDlMs, &t.RttLoadedUlMs, &t.JitterMs, &t.PdvMs, &t.LossIdlePct,
		&t.PopRttMs, &t.AccessRttMs, &t.Flags, &t.CalcVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if t.Labels == nil {
		t.Labels = []string{}
	}
	return t, err
}

type ThreadFilter struct {
	Status        string
	Label         string
	Province      string
	Query         string
	Sort          string
	IncludeHidden bool
	Limit         int
	Offset        int
}

func (f ThreadFilter) where(withStatus bool) (string, []any) {
	conds := []string{"s.status <> 'deleted'"}
	var args []any
	add := func(cond string, v any) {
		args = append(args, v)
		conds = append(conds, strings.ReplaceAll(cond, "$?", fmt.Sprintf("$%d", len(args))))
	}
	if !f.IncludeHidden {
		conds = append(conds, "t.hidden_at IS NULL")
	}
	if withStatus && (f.Status == "open" || f.Status == "closed") {
		add("t.status = $?", f.Status)
	}
	if f.Label != "" {
		add("$? = ANY(t.labels)", f.Label)
	}
	if f.Province != "" {
		add("s.province_code = $?", f.Province)
	}
	if f.Query != "" {
		add("strpos(lower(t.title || ' ' || t.body), lower($?)) > 0", f.Query)
	}
	return " WHERE " + strings.Join(conds, " AND "), args
}

func (s *Store) ListThreads(ctx context.Context, f ThreadFilter) ([]ThreadRow, error) {
	where, args := f.where(true)
	order := " ORDER BY t.created_at DESC, t.id DESC"
	switch f.Sort {
	case "active":
		order = " ORDER BY t.last_activity_at DESC, t.id DESC"
	case "comments":
		order = " ORDER BY 12 DESC, t.created_at DESC, t.id DESC"
	case "old":
		order = " ORDER BY t.created_at, t.id"
	}
	args = append(args, f.Limit, f.Offset)
	q := threadSelect + where + order + fmt.Sprintf(" LIMIT $%d OFFSET $%d", len(args)-1, len(args))
	rows, err := s.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ThreadRow
	for rows.Next() {
		t, err := scanThread(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

// CountThreads counts the threads matching every filter but the status, split by status.
func (s *Store) CountThreads(ctx context.Context, f ThreadFilter) (int, int, error) {
	where, args := f.where(false)
	var open, closed int
	err := s.pool.QueryRow(ctx, `
SELECT count(*) FILTER (WHERE t.status = 'open'), count(*) FILTER (WHERE t.status = 'closed')
FROM thread t JOIN session s ON s.id = t.session_id`+where, args...).Scan(&open, &closed)
	return open, closed, err
}

func (s *Store) GetThread(ctx context.Context, id int64) (*ThreadRow, error) {
	return scanThread(s.pool.QueryRow(ctx, threadSelect+` WHERE t.id = $1 AND s.status <> 'deleted'`, id))
}

type NewThread struct {
	SessionID string
	AccountID string
	Title     string
	Body      string
	Labels    []string
	Anonymous bool
}

// CreateThread returns ErrConflict with the existing thread's id when the session already has one.
func (s *Store) CreateThread(ctx context.Context, n NewThread) (int64, error) {
	var id int64
	err := s.pool.QueryRow(ctx, `
INSERT INTO thread (session_id, account_id, title, body, labels, anonymous) VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (session_id) DO NOTHING RETURNING id`, n.SessionID, n.AccountID, n.Title, n.Body, n.Labels, n.Anonymous).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		if err := s.pool.QueryRow(ctx, `SELECT id FROM thread WHERE session_id = $1`, n.SessionID).Scan(&id); err != nil {
			return 0, err
		}
		return id, ErrConflict
	}
	return id, err
}

type ThreadPatch struct {
	Title     *string
	Body      *string
	Labels    []string
	SetLabels bool
	Status    *string
	Locked    *bool
	Hidden    *bool
	Anonymous *bool
}

func (s *Store) UpdateThread(ctx context.Context, id int64, p ThreadPatch) error {
	sets := []string{"updated_at = now()"}
	args := []any{id}
	add := func(col string, v any) {
		args = append(args, v)
		sets = append(sets, fmt.Sprintf("%s = $%d", col, len(args)))
	}
	if p.Title != nil {
		add("title", *p.Title)
	}
	if p.Body != nil {
		add("body", *p.Body)
	}
	if p.SetLabels {
		add("labels", p.Labels)
	}
	if p.Status != nil {
		add("status", *p.Status)
	}
	if p.Locked != nil {
		add("locked", *p.Locked)
	}
	if p.Anonymous != nil {
		add("anonymous", *p.Anonymous)
	}
	if p.Hidden != nil {
		args = append(args, *p.Hidden)
		sets = append(sets, fmt.Sprintf("hidden_at = CASE WHEN $%d THEN coalesce(hidden_at, now()) END", len(args)))
	}
	tag, err := s.pool.Exec(ctx, `UPDATE thread SET `+strings.Join(sets, ", ")+` WHERE id = $1`, args...)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteThread(ctx context.Context, id int64) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM thread WHERE id = $1`, id)
	return err
}
