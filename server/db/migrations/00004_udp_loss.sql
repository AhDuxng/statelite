-- +goose Up
ALTER TABLE session_result
  ADD COLUMN loss_idle_pct real,
  ADD COLUMN loss_dl_pct real,
  ADD COLUMN loss_ul_pct real,
  ADD COLUMN loss_down_pct real,
  ADD COLUMN loss_up_pct real;

-- +goose Down
ALTER TABLE session_result
  DROP COLUMN loss_idle_pct,
  DROP COLUMN loss_dl_pct,
  DROP COLUMN loss_ul_pct,
  DROP COLUMN loss_down_pct,
  DROP COLUMN loss_up_pct;
