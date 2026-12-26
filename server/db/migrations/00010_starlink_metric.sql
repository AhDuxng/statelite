-- +goose Up
CREATE TABLE starlink_metric (
  country           char(2) NOT NULL,
  published_at      timestamptz NOT NULL,
  latency_p20_ms    real NOT NULL,
  latency_p50_ms    real NOT NULL,
  latency_p80_ms    real NOT NULL,
  download_p20_mbps real NOT NULL,
  download_p50_mbps real NOT NULL,
  download_p80_mbps real NOT NULL,
  upload_p20_mbps   real NOT NULL,
  upload_p50_mbps   real NOT NULL,
  upload_p80_mbps   real NOT NULL,
  fetched_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country, published_at)
);

-- +goose Down
DROP TABLE starlink_metric;
