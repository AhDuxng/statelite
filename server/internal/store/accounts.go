package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var ErrConflict = errors.New("conflict")

type Account struct {
	ID         string
	Email      string
	GoogleSub  string
	BannedAt   *time.Time
	CreatedAt  time.Time
	LastSeenAt time.Time
}

const (
	accountColumns  = `id::text, email, google_sub, banned_at, created_at, last_seen_at`
	accountColumnsA = `a.id::text, a.email, a.google_sub, a.banned_at, a.created_at, a.last_seen_at`
)

func (a *Account) targets() []any {
	return []any{&a.ID, &a.Email, &a.GoogleSub, &a.BannedAt, &a.CreatedAt, &a.LastSeenAt}
}

func scanAccount(row pgx.Row) (*Account, error) {
	a := &Account{}
	err := row.Scan(a.targets()...)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return a, err
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// UpsertGoogleAccount signs in by Google subject and keeps the email in step with the Google account.
// ErrConflict means another account already holds that email.
func (s *Store) UpsertGoogleAccount(ctx context.Context, newID, sub, email string, consentVersion int) (*Account, error) {
	a, err := scanAccount(s.pool.QueryRow(ctx, `
INSERT INTO account (id, email, google_sub, consent_version) VALUES ($1, $2, $3, $4)
ON CONFLICT (google_sub) DO UPDATE SET email = EXCLUDED.email
RETURNING `+accountColumns, newID, email, sub, consentVersion))
	if isUniqueViolation(err) {
		return nil, ErrConflict
	}
	return a, err
}

func (s *Store) DeleteAccount(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM account WHERE id = $1`, id)
	return err
}

func (s *Store) SetAccountBanned(ctx context.Context, id string, banned bool) error {
	tag, err := s.pool.Exec(ctx, `UPDATE account SET banned_at = CASE WHEN $2 THEN coalesce(banned_at, now()) END WHERE id = $1`, id, banned)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	if banned {
		_, err = s.pool.Exec(ctx, `DELETE FROM account_session WHERE account_id = $1`, id)
	}
	return err
}

func (s *Store) CreateAccountSession(ctx context.Context, tokenHash []byte, accountID string, expires time.Time) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO account_session (token_hash, account_id, expires_at) VALUES ($1, $2, $3)`, tokenHash, accountID, expires)
	return err
}

func (s *Store) AccountBySession(ctx context.Context, tokenHash []byte) (*Account, error) {
	a, err := scanAccount(s.pool.QueryRow(ctx, `
UPDATE account a SET last_seen_at = now() FROM account_session t
WHERE t.token_hash = $1 AND t.expires_at > now() AND a.id = t.account_id AND a.banned_at IS NULL
RETURNING `+accountColumnsA, tokenHash))
	return a, err
}

func (s *Store) DeleteAccountSession(ctx context.Context, tokenHash []byte) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM account_session WHERE token_hash = $1`, tokenHash)
	return err
}

func (s *Store) PurgeAccountData(ctx context.Context) (int64, error) {
	tag, err := s.pool.Exec(ctx, `DELETE FROM account_session WHERE expires_at < now()`)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

type AccountSummary struct {
	Account
	Threads  int
	Comments int
}

func (s *Store) ListAccounts(ctx context.Context, query string, limit int) ([]AccountSummary, error) {
	rows, err := s.pool.Query(ctx, `
SELECT `+accountColumnsA+`,
	(SELECT count(*) FROM thread t WHERE t.account_id = a.id), (SELECT count(*) FROM comment c WHERE c.account_id = a.id)
FROM account a WHERE $1 = '' OR a.email LIKE '%' || $1 || '%'
ORDER BY a.created_at DESC LIMIT $2`, query, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []AccountSummary
	for rows.Next() {
		var a AccountSummary
		if err := rows.Scan(append(a.targets(), &a.Threads, &a.Comments)...); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}
