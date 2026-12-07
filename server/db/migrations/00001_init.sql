-- +goose Up
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE net_label AS ENUM ('starlink_vn', 'starlink_roaming', 'test');
CREATE TYPE session_status AS ENUM ('issued', 'uploaded', 'computed', 'expired', 'deleted');
CREATE TYPE loc_source AS ENUM ('gps', 'network', 'pin');

CREATE TABLE device (
  id               uuid PRIMARY KEY,
  secret_hash      bytea NOT NULL,
  purchase_channel text CHECK (purchase_channel IN ('starlink', 'viettel', 'fpt')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz
);

CREATE TABLE node (
  id             text PRIMARY KEY,
  name           text NOT NULL,
  city           text,
  region         text NOT NULL,
  public_host    text NOT NULL,
  lat            double precision,
  lon            double precision,
  api_key_hash   bytea NOT NULL,
  max_sessions   int NOT NULL DEFAULT 2,
  enabled        boolean NOT NULL DEFAULT true,
  last_heartbeat jsonb,
  last_seen_at   timestamptz
);

CREATE TABLE geofeed_snapshot (
  id          bigserial PRIMARY KEY,
  fetched_at  timestamptz NOT NULL,
  feed_sha256 bytea NOT NULL,
  pops_sha256 bytea NOT NULL,
  feed_csv    bytea NOT NULL,
  pops_csv    bytea NOT NULL,
  UNIQUE (feed_sha256, pops_sha256)
);

CREATE TABLE geofeed_prefix (
  snapshot_id bigint NOT NULL REFERENCES geofeed_snapshot(id) ON DELETE CASCADE,
  prefix      cidr NOT NULL,
  country     text NOT NULL,
  region      text,
  city        text,
  pop         text,
  PRIMARY KEY (snapshot_id, prefix)
);

CREATE TABLE country (
  iso2    char(2) PRIMARY KEY,
  name_vi text NOT NULL,
  name_en text NOT NULL,
  geom    geography(MultiPolygon, 4326) NOT NULL,
  source  text NOT NULL
);
CREATE INDEX country_geom_gix ON country USING gist (geom);

CREATE TABLE province (
  code        text PRIMARY KEY,
  name_vi     text NOT NULL,
  name_en     text NOT NULL,
  slug        text NOT NULL UNIQUE,
  geom        geometry(MultiPolygon, 4326) NOT NULL,
  source      text NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX province_geom_gix ON province USING gist (geom);

CREATE TABLE session (
  id                  uuid PRIMARY KEY,
  device_id           uuid NOT NULL REFERENCES device(id),
  node_id             text NOT NULL REFERENCES node(id),
  status              session_status NOT NULL DEFAULT 'issued',
  mode                text NOT NULL,
  net_label           net_label NOT NULL,
  geofeed_prefix      cidr,
  geofeed_snapshot_id bigint REFERENCES geofeed_snapshot(id) ON DELETE SET NULL,
  asn                 int,
  pop                 text,
  ip_family           smallint NOT NULL,
  params              jsonb NOT NULL,
  protocol_version    int NOT NULL,
  engine_version      text NOT NULL,
  client              jsonb NOT NULL,
  consent_version     text NOT NULL,
  location            geography(Point, 4326),
  loc_accuracy_m      real,
  loc_source          loc_source,
  connection_type     text,
  purchase_channel    text,
  province_code       text REFERENCES province(code),
  country_code        char(2),
  geofeed_country     char(2),
  share_id            text NOT NULL UNIQUE,
  hide_point          boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  uploaded_at         timestamptz,
  computed_at         timestamptz,
  deleted_at          timestamptz
);
CREATE INDEX session_device_created_idx ON session (device_id, created_at DESC, id DESC);
CREATE INDEX session_status_created_idx ON session (status, created_at);
CREATE INDEX session_node_issued_idx ON session (node_id, created_at) WHERE status = 'issued';
CREATE INDEX session_location_gix ON session USING gist (location);

CREATE TABLE session_raw (
  session_id     uuid PRIMARY KEY REFERENCES session(id) ON DELETE CASCADE,
  node_id        text NOT NULL,
  sha256         bytea NOT NULL,
  size_bytes     int NOT NULL,
  format_version int NOT NULL,
  received_at    timestamptz NOT NULL DEFAULT now(),
  blob           bytea NOT NULL
);

CREATE TABLE session_result (
  session_id            uuid PRIMARY KEY REFERENCES session(id) ON DELETE CASCADE,
  calc_version          int NOT NULL,
  cc_algo               text,
  is_full_test          boolean NOT NULL,
  flags                 text[] NOT NULL DEFAULT '{}',
  dl_mbps_mean real, dl_mbps_steady real, dl_mbps_p10 real, dl_mbps_p90 real,
  ul_mbps_mean real, ul_mbps_steady real, ul_mbps_p10 real, ul_mbps_p90 real,
  rtt_idle_min real, rtt_idle_p50 real, rtt_idle_p95 real,
  rtt_dl_p50 real, rtt_dl_p95 real, rtt_dl_mean real,
  rtt_ul_p50 real, rtt_ul_p95 real, rtt_ul_mean real,
  buffer_delay_pct_dl real, buffer_delay_pct_ul real,
  jitter_ms real,
  pdv_ms real,
  probe_loss_pct real,
  tcp_efficiency_pct_dl real,
  dl_streams_used smallint, ul_streams_used smallint,
  browse_ms_median real,
  stream_startup_ms real, stream_stalls smallint, stream_stall_ms real,
  stream_max_level text, stream_native_hls boolean,
  data_used_mb real,
  series jsonb,
  computed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE aggregate_province (
  province_code text NOT NULL,
  window_days   int NOT NULL,
  metric        text NOT NULL,
  n_devices     int NOT NULL,
  n_sessions    int NOT NULL,
  p10 real, p50 real, p90 real, ci95_lo real, ci95_hi real,
  top_node_id   text,
  period_start  timestamptz NOT NULL,
  period_end    timestamptz NOT NULL,
  computed_at   timestamptz NOT NULL,
  PRIMARY KEY (province_code, window_days, metric)
);

CREATE TABLE aggregate_month (
  period        text NOT NULL,
  province_code text NOT NULL,
  metric        text NOT NULL,
  n_devices     int NOT NULL,
  n_sessions    int NOT NULL,
  p50 real,
  computed_at   timestamptz NOT NULL,
  PRIMARY KEY (period, province_code, metric)
);

-- +goose Down
DROP TABLE IF EXISTS aggregate_month;
DROP TABLE IF EXISTS aggregate_province;
DROP TABLE IF EXISTS session_result;
DROP TABLE IF EXISTS session_raw;
DROP TABLE IF EXISTS session;
DROP TABLE IF EXISTS province;
DROP TABLE IF EXISTS country;
DROP TABLE IF EXISTS geofeed_prefix;
DROP TABLE IF EXISTS geofeed_snapshot;
DROP TABLE IF EXISTS node;
DROP TABLE IF EXISTS device;
DROP TYPE IF EXISTS loc_source;
DROP TYPE IF EXISTS session_status;
DROP TYPE IF EXISTS net_label;
