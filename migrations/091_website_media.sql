-- Extend the existing image ledger. Older hosted and inline images remain valid.
ALTER TABLE image_uploads
 ADD COLUMN IF NOT EXISTS website_id text,
 ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'ready',
 ADD COLUMN IF NOT EXISTS mime text,
 ADD COLUMN IF NOT EXISTS width integer,
 ADD COLUMN IF NOT EXISTS height integer,
 ADD COLUMN IF NOT EXISTS alt text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS blob_pathname text,
 ADD COLUMN IF NOT EXISTS reservation_expires_at timestamptz,
 ADD COLUMN IF NOT EXISTS quota_released_at timestamptz;

DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='image_uploads_media_state') THEN
  ALTER TABLE image_uploads ADD CONSTRAINT image_uploads_media_state CHECK(state IN('reserved','ready','failed'));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='image_uploads_website_id') THEN
  ALTER TABLE image_uploads ADD CONSTRAINT image_uploads_website_id CHECK(
   website_id IS NULL OR website_id='primary' OR website_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='image_uploads_ready_media') THEN
  ALTER TABLE image_uploads ADD CONSTRAINT image_uploads_ready_media CHECK(
   website_id IS NULL OR state<>'ready' OR (mime='image/webp' AND width>0 AND height>0 AND length(url)>0 AND blob_pathname IS NOT NULL) IS TRUE
  );
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS image_uploads_website_ready ON image_uploads(organization_id,website_id,created_at DESC,id) WHERE website_id IS NOT NULL AND state='ready';
CREATE UNIQUE INDEX IF NOT EXISTS image_uploads_blob_pathname ON image_uploads(blob_pathname) WHERE blob_pathname IS NOT NULL;
CREATE INDEX IF NOT EXISTS image_uploads_reservation_cleanup ON image_uploads(reservation_expires_at) WHERE website_id IS NOT NULL AND state IN('reserved','failed') AND quota_released_at IS NULL;

-- Failed or interrupted uploads retain their reservation until their exact Blob
-- pathname has been removed. Cleanup can then release bytes once, atomically.
-- No migration uploads, removes assets, or changes existing storage counters.
