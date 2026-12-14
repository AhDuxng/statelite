-- +goose Up
ALTER TABLE device ADD COLUMN merged_into uuid REFERENCES device(id) ON DELETE CASCADE;

-- +goose Down
ALTER TABLE device DROP COLUMN merged_into;
