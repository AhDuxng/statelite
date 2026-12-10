-- +goose Up
CREATE TABLE node_ref_sample (
  node_id       text NOT NULL REFERENCES node(id) ON DELETE CASCADE,
  target        text NOT NULL,
  at            timestamptz NOT NULL,
  sent          smallint NOT NULL,
  received      smallint NOT NULL,
  rtt_min_ms    real,
  rtt_median_ms real,
  PRIMARY KEY (node_id, target, at)
);

CREATE TABLE alert (
  id          bigserial PRIMARY KEY,
  kind        text NOT NULL,
  subject     text NOT NULL,
  detail      jsonb NOT NULL DEFAULT '{}',
  opened_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE UNIQUE INDEX alert_open_idx ON alert (kind, subject) WHERE resolved_at IS NULL;

-- +goose Down
DROP TABLE alert;
DROP TABLE node_ref_sample;
