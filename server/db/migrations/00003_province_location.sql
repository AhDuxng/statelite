-- +goose Up
ALTER TYPE loc_source ADD VALUE IF NOT EXISTS 'province';

-- +goose Down
UPDATE session SET loc_source = NULL, province_code = NULL, country_code = NULL WHERE loc_source = 'province';
ALTER TYPE loc_source RENAME TO loc_source_old;
CREATE TYPE loc_source AS ENUM ('gps', 'network', 'pin');
ALTER TABLE session ALTER COLUMN loc_source TYPE loc_source USING loc_source::text::loc_source;
DROP TYPE loc_source_old;
