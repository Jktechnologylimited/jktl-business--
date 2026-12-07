-- Extend the existing Sales Engine. No customer/order/subscription migration.
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS outreach_status text NOT NULL DEFAULT 'preparing';
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS prepared_by uuid REFERENCES admin_users(id);
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS prepared_message text NOT NULL DEFAULT '';
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS prepared_kind text NOT NULL DEFAULT 'introduction';
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS content_version integer NOT NULL DEFAULT 1;
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS reviewed_content_version integer;
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES admin_users(id);
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS review_note text NOT NULL DEFAULT '';
ALTER TABLE sales_leads ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
UPDATE sales_leads SET prepared_by=created_by, outreach_status=CASE stage
  WHEN 'converted' THEN 'converted' WHEN 'not_interested' THEN 'declined'
  WHEN 'payment_pending' THEN 'payment_pending' WHEN 'interested' THEN 'interested'
  WHEN 'negotiating' THEN 'interested' WHEN 'demo_sent' THEN 'contacted'
  WHEN 'permission_requested' THEN 'contacted' ELSE 'preparing' END
WHERE prepared_by IS NULL;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='sales_outreach_status_check') THEN
  ALTER TABLE sales_leads ADD CONSTRAINT sales_outreach_status_check CHECK(outreach_status IN('preparing','awaiting_review','ready','contacted','interested','payment_pending','converted','declined'));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='sales_outreach_priority_check') THEN
  ALTER TABLE sales_leads ADD CONSTRAINT sales_outreach_priority_check CHECK(priority IN('low','normal','high'));
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS sales_outreach_queue_idx ON sales_leads(outreach_status,assigned_to,next_followup_at,updated_at);
-- One contact attempt per reviewed message revision. Opening a tool leaves an
-- unresolved attempt until the Founder confirms its outcome; timeout never
-- automatically retries an outreach that might actually have been sent.
CREATE TABLE IF NOT EXISTS sales_outreach_attempts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 prospect_id uuid NOT NULL REFERENCES sales_leads(prospect_id) ON DELETE CASCADE,
 content_version integer NOT NULL,
 actor_id uuid NOT NULL REFERENCES admin_users(id),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN('reserved','in_progress','contacted','released')),
 reserved_until timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
 channel text CHECK(channel IN('copy','whatsapp','call')),
 opened_at timestamptz, contacted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(prospect_id,content_version)
);
-- Unique contact ownership prevents two differently named imports from being
-- contacted in parallel. Follow-ups reuse the original lead and its history.
CREATE TABLE IF NOT EXISTS sales_outreach_contact_keys(
 contact_key text PRIMARY KEY,
 prospect_id uuid NOT NULL REFERENCES sales_leads(prospect_id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION reserve_sales_contact_keys(lead_id uuid,keys text[]) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE saved integer;
BEGIN
 INSERT INTO sales_outreach_contact_keys(contact_key,prospect_id) SELECT k,lead_id FROM unnest(keys) k ORDER BY k
 ON CONFLICT(contact_key) DO UPDATE SET prospect_id=EXCLUDED.prospect_id
 WHERE sales_outreach_contact_keys.prospect_id=EXCLUDED.prospect_id;
 GET DIAGNOSTICS saved=ROW_COUNT;
 IF saved<>cardinality(keys) THEN RAISE EXCEPTION 'Contact already belongs to another sales lead' USING ERRCODE='23514'; END IF;
 RETURN true;
EXCEPTION WHEN check_violation THEN
 -- The exception block rolls back every key from this attempt, including keys
 -- inserted before a conflicting phone/email was encountered.
 RETURN false;
END $$;
CREATE OR REPLACE FUNCTION sales_outreach_stage_sync() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.stage IS DISTINCT FROM OLD.stage THEN
  IF NEW.stage='converted' THEN NEW.outreach_status='converted';
  ELSIF NEW.stage='not_interested' THEN NEW.outreach_status='declined';
  ELSIF NEW.stage='payment_pending' THEN NEW.outreach_status='payment_pending';
  ELSIF NEW.stage IN('interested','negotiating') THEN NEW.outreach_status='interested';
  END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sales_outreach_stage_sync ON sales_leads;
CREATE TRIGGER sales_outreach_stage_sync BEFORE UPDATE ON sales_leads FOR EACH ROW EXECUTE FUNCTION sales_outreach_stage_sync();
