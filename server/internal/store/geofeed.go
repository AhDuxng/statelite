package store

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"time"

	"github.com/jackc/pgx/v5"
)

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

// SaveGeofeed stores the download as the latest snapshot and logs what changed against the snapshot that was latest
// before it. A feed that returns to an earlier content reuses that snapshot row, and the change is logged all the same.
func (s *Store) SaveGeofeed(ctx context.Context, feed, pops []byte, feedSum, popsSum [32]byte, prefixes []GeofeedPrefix) (int64, bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, false, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	var previous int64
	err = tx.QueryRow(ctx, `SELECT id FROM geofeed_snapshot ORDER BY fetched_at DESC LIMIT 1`).Scan(&previous)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, false, err
	}
	var id int64
	created := true
	err = tx.QueryRow(ctx, `
		INSERT INTO geofeed_snapshot (fetched_at, feed_sha256, pops_sha256, feed_csv, pops_csv)
		VALUES (now(), $1, $2, $3, $4)
		ON CONFLICT (feed_sha256, pops_sha256) DO NOTHING RETURNING id`, feedSum[:], popsSum[:], feed, pops).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		created = false
		err = tx.QueryRow(ctx, `UPDATE geofeed_snapshot SET fetched_at = now() WHERE feed_sha256 = $1 AND pops_sha256 = $2 RETURNING id`, feedSum[:], popsSum[:]).Scan(&id)
	}
	if err != nil {
		return 0, false, err
	}
	if created {
		rows := make([][]any, len(prefixes))
		for i, p := range prefixes {
			rows[i] = []any{id, p.Prefix, p.Country, nullable(p.Region), nullable(p.City), nullable(p.Pop)}
		}
		if _, err := tx.CopyFrom(ctx, pgx.Identifier{"geofeed_prefix"}, []string{"snapshot_id", "prefix", "country", "region", "city", "pop"}, pgx.CopyFromRows(dedupe(rows))); err != nil {
			return 0, false, fmt.Errorf("copy prefixes: %w", err)
		}
	}
	if err := logGeofeedChanges(ctx, tx, previous, id); err != nil {
		return 0, false, fmt.Errorf("log changes: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM geofeed_snapshot WHERE id NOT IN (SELECT id FROM geofeed_snapshot ORDER BY fetched_at DESC LIMIT 30)`); err != nil {
		return 0, false, err
	}
	return id, created, tx.Commit(ctx)
}

func logGeofeedChanges(ctx context.Context, tx pgx.Tx, previous, current int64) error {
	if previous == current {
		return nil
	}
	if previous == 0 {
		_, err := tx.Exec(ctx, `
			INSERT INTO geofeed_change (observed_at, kind, prefix, country, region, city, pop)
			SELECT now(), 'baseline', prefix, country, region, city, pop FROM geofeed_prefix WHERE snapshot_id = $1`, current)
		return err
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO geofeed_change (observed_at, kind, prefix, country, region, city, pop, prev_country, prev_region, prev_city, prev_pop)
		SELECT now(),
			CASE WHEN o.prefix IS NULL THEN 'added' WHEN n.prefix IS NULL THEN 'removed' ELSE 'changed' END,
			coalesce(n.prefix, o.prefix),
			CASE WHEN n.prefix IS NULL THEN o.country ELSE n.country END,
			CASE WHEN n.prefix IS NULL THEN o.region ELSE n.region END,
			CASE WHEN n.prefix IS NULL THEN o.city ELSE n.city END,
			CASE WHEN n.prefix IS NULL THEN o.pop ELSE n.pop END,
			CASE WHEN n.prefix IS NOT NULL THEN o.country END,
			CASE WHEN n.prefix IS NOT NULL THEN o.region END,
			CASE WHEN n.prefix IS NOT NULL THEN o.city END,
			CASE WHEN n.prefix IS NOT NULL THEN o.pop END
		FROM (SELECT prefix, country, region, city, pop FROM geofeed_prefix WHERE snapshot_id = $1) n
		FULL OUTER JOIN (SELECT prefix, country, region, city, pop FROM geofeed_prefix WHERE snapshot_id = $2) o ON o.prefix = n.prefix
		WHERE o.prefix IS NULL OR n.prefix IS NULL
			OR (n.country, n.region, n.city, n.pop) IS DISTINCT FROM (o.country, o.region, o.city, o.pop)`, current, previous)
	return err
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

type NetworkPrefix struct {
	Prefix    netip.Prefix
	Region    *string
	City      *string
	Pop       *string
	FirstSeen *time.Time
	Baseline  bool
}

type NetworkChange struct {
	ObservedAt  time.Time
	Kind        string
	Prefix      netip.Prefix
	Country     string
	Region      *string
	City        *string
	Pop         *string
	PrevCountry *string
	PrevRegion  *string
	PrevCity    *string
	PrevPop     *string
}

type NetworkView struct {
	SnapshotAt   *time.Time
	TrackedSince *time.Time
	Prefixes     []NetworkPrefix
	Changes      []NetworkChange
}

// Network returns what the latest geofeed snapshot lists for one country and the logged changes that touch it,
// newest first.
func (s *Store) Network(ctx context.Context, country string, changeLimit int) (*NetworkView, error) {
	v := &NetworkView{Prefixes: []NetworkPrefix{}, Changes: []NetworkChange{}}
	err := s.pool.QueryRow(ctx, `
		SELECT (SELECT max(fetched_at) FROM geofeed_snapshot), (SELECT min(observed_at) FROM geofeed_change WHERE kind = 'baseline')`).Scan(&v.SnapshotAt, &v.TrackedSince)
	if err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT p.prefix, p.region, p.city, p.pop, c.observed_at, coalesce(c.kind = 'baseline', false)
		FROM geofeed_prefix p
		LEFT JOIN LATERAL (
			SELECT observed_at, kind FROM geofeed_change
			WHERE prefix = p.prefix AND kind IN ('baseline', 'added') ORDER BY observed_at DESC LIMIT 1
		) c ON true
		WHERE p.snapshot_id = (SELECT id FROM geofeed_snapshot ORDER BY fetched_at DESC LIMIT 1) AND p.country = $1
		ORDER BY family(p.prefix), p.prefix`, country)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p NetworkPrefix
		if err := rows.Scan(&p.Prefix, &p.Region, &p.City, &p.Pop, &p.FirstSeen, &p.Baseline); err != nil {
			return nil, err
		}
		v.Prefixes = append(v.Prefixes, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	changes, err := s.pool.Query(ctx, `
		SELECT observed_at, kind, prefix, country, region, city, pop, prev_country, prev_region, prev_city, prev_pop
		FROM geofeed_change
		WHERE kind <> 'baseline' AND (country = $1 OR prev_country = $1)
		ORDER BY observed_at DESC, family(prefix), prefix LIMIT $2`, country, changeLimit)
	if err != nil {
		return nil, err
	}
	defer changes.Close()
	for changes.Next() {
		var c NetworkChange
		if err := changes.Scan(&c.ObservedAt, &c.Kind, &c.Prefix, &c.Country, &c.Region, &c.City, &c.Pop, &c.PrevCountry, &c.PrevRegion, &c.PrevCity, &c.PrevPop); err != nil {
			return nil, err
		}
		v.Changes = append(v.Changes, c)
	}
	return v, changes.Err()
}
