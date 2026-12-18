-- +goose Up
CREATE TABLE account (
  id              uuid PRIMARY KEY,
  email           text NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) <= 254),
  google_sub      text NOT NULL UNIQUE,
  consent_version int NOT NULL,
  banned_at       timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE account_session (
  token_hash bytea PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX account_session_account_idx ON account_session (account_id);

CREATE TABLE thread (
  id               bigserial PRIMARY KEY,
  session_id       uuid NOT NULL UNIQUE REFERENCES session(id) ON DELETE CASCADE,
  account_id       uuid REFERENCES account(id) ON DELETE SET NULL,
  title            text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  body             text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  labels           text[] NOT NULL DEFAULT '{}',
  anonymous        boolean NOT NULL DEFAULT false,
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  locked           boolean NOT NULL DEFAULT false,
  hidden_at        timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX thread_activity_idx ON thread (last_activity_at DESC);
CREATE INDEX thread_account_idx ON thread (account_id);

CREATE TABLE comment (
  id         bigserial PRIMARY KEY,
  thread_id  bigint NOT NULL REFERENCES thread(id) ON DELETE CASCADE,
  account_id uuid REFERENCES account(id) ON DELETE SET NULL,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  anonymous  boolean NOT NULL DEFAULT false,
  hidden_at  timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at  timestamptz
);
CREATE INDEX comment_thread_idx ON comment (thread_id, id);
CREATE INDEX comment_account_idx ON comment (account_id);

CREATE TABLE content_report (
  id          bigserial PRIMARY KEY,
  thread_id   bigint REFERENCES thread(id) ON DELETE CASCADE,
  comment_id  bigint REFERENCES comment(id) ON DELETE CASCADE,
  account_id  uuid REFERENCES account(id) ON DELETE SET NULL,
  reason      text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CHECK ((thread_id IS NULL) <> (comment_id IS NULL))
);
CREATE INDEX content_report_open_idx ON content_report (created_at DESC) WHERE resolved_at IS NULL;

-- +goose Down
DROP TABLE content_report;
DROP TABLE comment;
DROP TABLE thread;
DROP TABLE account_session;
DROP TABLE account;
