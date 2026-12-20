-- Optional seasonal consent is separate from product promotions and starts OFF.
ALTER TABLE email_preferences ADD COLUMN IF NOT EXISTS seasonal_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE email_preferences ADD COLUMN IF NOT EXISTS seasonal_consent_at timestamptz;
CREATE TABLE IF NOT EXISTS holiday_greeting_settings(
 id boolean PRIMARY KEY DEFAULT true CHECK(id),enabled boolean NOT NULL DEFAULT false,
 enabled_by uuid REFERENCES admin_users(id),updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO holiday_greeting_settings(id) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS holiday_campaigns(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),occasion_key text NOT NULL CHECK(occasion_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 name text NOT NULL,kind text NOT NULL CHECK(kind IN('fixed','easter','verified','custom')),calendar_year integer NOT NULL CHECK(calendar_year BETWEEN 2026 AND 2199),
 send_date date,send_time time NOT NULL DEFAULT '08:00',date_verified boolean NOT NULL DEFAULT false,
 subject text NOT NULL,message text NOT NULL,enabled boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','APPROVED','PAUSED','CANCELLED')),
 revision integer NOT NULL DEFAULT 1,approved_by uuid REFERENCES admin_users(id),approved_at timestamptz,
 created_by uuid REFERENCES admin_users(id),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(occasion_key,calendar_year),CHECK(NOT enabled OR status='APPROVED'),
 CHECK(status<>'APPROVED' OR send_date IS NOT NULL AND approved_by IS NOT NULL AND approved_at IS NOT NULL AND(kind<>'verified' OR date_verified))
);
CREATE TABLE IF NOT EXISTS holiday_campaign_audit(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,campaign_id uuid REFERENCES holiday_campaigns(id),
 actor_id uuid REFERENCES admin_users(id),event text NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
-- Reuse the existing paced email outbox and provider history, never another sender.
ALTER TABLE distribution_program_notices ADD COLUMN IF NOT EXISTS holiday_campaign_id uuid REFERENCES holiday_campaigns(id);
ALTER TABLE distribution_program_notices ADD COLUMN IF NOT EXISTS holiday_occasion_key text;
ALTER TABLE distribution_program_notices ADD COLUMN IF NOT EXISTS holiday_year integer;
ALTER TABLE distribution_program_notices ADD COLUMN IF NOT EXISTS holiday_revision integer;
CREATE UNIQUE INDEX IF NOT EXISTS holiday_recipient_once ON distribution_program_notices(holiday_occasion_key,holiday_year,lower(recipient_email)) WHERE holiday_campaign_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS holiday_due_campaigns ON holiday_campaigns(send_date,send_time) WHERE enabled AND status='APPROVED';
