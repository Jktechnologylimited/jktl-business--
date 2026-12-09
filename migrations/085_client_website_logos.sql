-- Owner-prepared logos exist before a customer tenant is created. They remain
-- public website assets after handover or removal of the preparing team account.
CREATE TABLE IF NOT EXISTS client_website_logos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
 digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
 data bytea NOT NULL CHECK(octet_length(data) BETWEEN 12 AND 524288),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(created_by,digest)
);
