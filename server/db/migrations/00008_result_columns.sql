-- +goose Up
ALTER TABLE session_result
  ADD COLUMN rtt_idle_mean real,
  ADD COLUMN dl_limit_network_pct real,
  ADD COLUMN dl_limit_receiver_pct real,
  ADD COLUMN dl_limit_sender_pct real;

-- +goose Down
ALTER TABLE session_result
  DROP COLUMN rtt_idle_mean,
  DROP COLUMN dl_limit_network_pct,
  DROP COLUMN dl_limit_receiver_pct,
  DROP COLUMN dl_limit_sender_pct;
