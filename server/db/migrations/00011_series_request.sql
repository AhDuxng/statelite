-- +goose Up
CREATE TABLE series_request (
  id         bigserial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  reason     text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied')),
  tests_left int NOT NULL DEFAULT 0 CHECK (tests_left >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE UNIQUE INDEX series_request_pending_idx ON series_request (account_id) WHERE status = 'pending';
CREATE INDEX series_request_account_idx ON series_request (account_id, id DESC);

-- +goose Down
DROP TABLE series_request;
