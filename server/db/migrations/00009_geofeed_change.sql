-- +goose Up
CREATE TABLE geofeed_change (
  id           bigserial PRIMARY KEY,
  observed_at  timestamptz NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('baseline', 'added', 'removed', 'changed')),
  prefix       cidr NOT NULL,
  country      text NOT NULL,
  region       text,
  city         text,
  pop          text,
  prev_country text,
  prev_region  text,
  prev_city    text,
  prev_pop     text
);
CREATE INDEX geofeed_change_prefix_idx ON geofeed_change (prefix, observed_at DESC);
CREATE INDEX geofeed_change_observed_idx ON geofeed_change (observed_at DESC) WHERE kind <> 'baseline';

-- Snapshots stored before this table existed: the oldest one is the baseline, each later one is compared with the
-- one before it. fetched_at is the last time a snapshot was seen, so a change is dated one refresh (a day) after
-- the previous snapshot was last seen, and never later than the snapshot that carries it.
INSERT INTO geofeed_change (observed_at, kind, prefix, country, region, city, pop)
SELECT s.fetched_at, 'baseline', p.prefix, p.country, p.region, p.city, p.pop
FROM geofeed_snapshot s
JOIN geofeed_prefix p ON p.snapshot_id = s.id
WHERE s.id = (SELECT min(id) FROM geofeed_snapshot);

INSERT INTO geofeed_change (observed_at, kind, prefix, country, region, city, pop, prev_country, prev_region, prev_city, prev_pop)
SELECT least(pair.prev_fetched_at + interval '1 day', pair.fetched_at), d.kind, d.prefix, d.country, d.region, d.city, d.pop,
       d.prev_country, d.prev_region, d.prev_city, d.prev_pop
FROM (
  SELECT id, fetched_at, lag(id) OVER (ORDER BY id) AS prev_id, lag(fetched_at) OVER (ORDER BY id) AS prev_fetched_at
  FROM geofeed_snapshot
) pair
CROSS JOIN LATERAL (
  SELECT CASE WHEN o.prefix IS NULL THEN 'added' WHEN n.prefix IS NULL THEN 'removed' ELSE 'changed' END AS kind,
         coalesce(n.prefix, o.prefix) AS prefix,
         CASE WHEN n.prefix IS NULL THEN o.country ELSE n.country END AS country,
         CASE WHEN n.prefix IS NULL THEN o.region ELSE n.region END AS region,
         CASE WHEN n.prefix IS NULL THEN o.city ELSE n.city END AS city,
         CASE WHEN n.prefix IS NULL THEN o.pop ELSE n.pop END AS pop,
         CASE WHEN n.prefix IS NOT NULL THEN o.country END AS prev_country,
         CASE WHEN n.prefix IS NOT NULL THEN o.region END AS prev_region,
         CASE WHEN n.prefix IS NOT NULL THEN o.city END AS prev_city,
         CASE WHEN n.prefix IS NOT NULL THEN o.pop END AS prev_pop
  FROM (SELECT prefix, country, region, city, pop FROM geofeed_prefix WHERE snapshot_id = pair.id) n
  FULL OUTER JOIN (SELECT prefix, country, region, city, pop FROM geofeed_prefix WHERE snapshot_id = pair.prev_id) o ON o.prefix = n.prefix
  WHERE o.prefix IS NULL OR n.prefix IS NULL
     OR (n.country, n.region, n.city, n.pop) IS DISTINCT FROM (o.country, o.region, o.city, o.pop)
) d
WHERE pair.prev_id IS NOT NULL
ORDER BY pair.id, d.prefix;

-- +goose Down
DROP TABLE geofeed_change;
