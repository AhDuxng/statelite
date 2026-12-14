-- +goose Up
ALTER TABLE session_result
  ADD COLUMN pop_rtt_ms real,
  ADD COLUMN access_rtt_ms real;

-- +goose Down
ALTER TABLE session_result
  DROP COLUMN pop_rtt_ms,
  DROP COLUMN access_rtt_ms;
