-- Expand preview lifecycle without changing existing tokens or expiry values.
-- This prebuild migration must remain compatible with the currently live code.
ALTER TABLE client_website_drafts ADD COLUMN IF NOT EXISTS preview_token text;
ALTER TABLE client_website_drafts ADD COLUMN IF NOT EXISTS preview_revoked_at timestamptz;
ALTER TABLE client_website_drafts ADD COLUMN IF NOT EXISTS preview_created_at timestamptz;
ALTER TABLE client_website_drafts ADD COLUMN IF NOT EXISTS preview_updated_at timestamptz;
ALTER TABLE client_website_drafts ADD COLUMN IF NOT EXISTS preview_last_accessed_at timestamptz;
ALTER TABLE client_website_drafts ADD COLUMN IF NOT EXISTS preview_access_count bigint NOT NULL DEFAULT 0;
ALTER TABLE client_website_drafts ADD COLUMN IF NOT EXISTS preview_expiration_mode text NOT NULL DEFAULT 'never';
ALTER TABLE client_website_drafts ADD COLUMN IF NOT EXISTS preview_settings_initialized boolean NOT NULL DEFAULT false;

-- The original anonymous check couples a token to a mandatory expiration.
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT conname FROM pg_constraint
  WHERE conrelid='client_website_drafts'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%(preview_hash IS NULL)%'
   AND pg_get_constraintdef(oid) LIKE '%(preview_expires_at IS NULL)%'
   AND pg_get_constraintdef(oid) LIKE '% = %'
 LOOP EXECUTE format('ALTER TABLE client_website_drafts DROP CONSTRAINT %I',c.conname); END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='client_website_drafts'::regclass AND conname='client_preview_token_format') THEN
  ALTER TABLE client_website_drafts ADD CONSTRAINT client_preview_token_format CHECK(preview_token IS NULL OR preview_token ~ '^[a-f0-9]{64}$');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='client_website_drafts'::regclass AND conname='client_preview_expiration_mode') THEN
  ALTER TABLE client_website_drafts ADD CONSTRAINT client_preview_expiration_mode CHECK(preview_expiration_mode IN('never','7d','30d','60d','90d','custom'));
 END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS client_preview_token_unique ON client_website_drafts(preview_token) WHERE preview_token IS NOT NULL;

-- Existing seven-day links keep their exact timestamp. Never reactivate expired
-- or revoked links during a deployment, including on repeat migration runs.
UPDATE client_website_drafts d SET
 preview_created_at=CASE WHEN preview_hash IS NOT NULL THEN created_at ELSE NULL END,
 preview_updated_at=updated_at,
 preview_expiration_mode=CASE WHEN preview_expires_at IS NULL THEN 'never' ELSE '7d' END,
 preview_revoked_at=CASE WHEN state='CLAIMED' THEN COALESCE(claimed_at,updated_at)
   WHEN preview_hash IS NULL AND EXISTS(SELECT 1 FROM distribution_audit a WHERE a.event='CLIENT_PREVIEW_REVOKED' AND a.detail->>'draft'=d.id::text) THEN updated_at
   ELSE NULL END,
 preview_settings_initialized=true
 WHERE NOT preview_settings_initialized;
ALTER TABLE client_website_drafts ALTER COLUMN preview_settings_initialized SET DEFAULT true;
