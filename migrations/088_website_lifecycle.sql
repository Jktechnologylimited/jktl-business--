-- Website lifecycle only. Organization accounts, billing, domains and shared assets survive.
ALTER TABLE business_profiles
 ADD COLUMN IF NOT EXISTS website_deleted_at timestamptz,
 ADD COLUMN IF NOT EXISTS website_deleted_by text,
 ADD COLUMN IF NOT EXISTS website_scheduled_purge_at timestamptz,
 ADD COLUMN IF NOT EXISTS website_purged_at timestamptz;
ALTER TABLE business_websites
 ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
 ADD COLUMN IF NOT EXISTS deleted_by text,
 ADD COLUMN IF NOT EXISTS scheduled_purge_at timestamptz,
 ADD COLUMN IF NOT EXISTS purged_at timestamptz;
CREATE INDEX IF NOT EXISTS website_primary_purge_due ON business_profiles(website_scheduled_purge_at)
 WHERE website_deleted_at IS NOT NULL AND website_purged_at IS NULL;
CREATE INDEX IF NOT EXISTS website_additional_purge_due ON business_websites(scheduled_purge_at)
 WHERE deleted_at IS NOT NULL AND purged_at IS NULL;
CREATE TABLE IF NOT EXISTS website_lifecycle_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES organizations(id),
 site_id uuid,
 actor_id text NOT NULL,
 event text NOT NULL CHECK(event IN('UNPUBLISHED','DELETED','RESTORED','PURGED')),
 detail jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS website_lifecycle_history ON website_lifecycle_events(organization_id,created_at DESC);

-- Protect soft-deleted content even while an older deployment is still serving writes.
-- Restoration never publishes, changes an address or extends a recovery deadline.
CREATE OR REPLACE FUNCTION protect_deleted_website() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_doc jsonb; new_doc jsonb; old_deleted timestamptz; new_deleted timestamptz;
 old_deadline timestamptz; new_deadline timestamptz; old_purged timestamptz; new_purged timestamptz;
 old_template text; new_template text; content_changed boolean;
BEGIN
 IF TG_TABLE_NAME='business_profiles' THEN
  old_doc:=OLD.website_document; new_doc:=NEW.website_document;
  old_deleted:=OLD.website_deleted_at; new_deleted:=NEW.website_deleted_at;
  old_deadline:=OLD.website_scheduled_purge_at; new_deadline:=NEW.website_scheduled_purge_at;
  old_purged:=OLD.website_purged_at; new_purged:=NEW.website_purged_at;
  old_template:=OLD.website_template_id; new_template:=NEW.website_template_id;
 ELSE
  old_doc:=OLD.document; new_doc:=NEW.document;
  old_deleted:=OLD.deleted_at; new_deleted:=NEW.deleted_at;
  old_deadline:=OLD.scheduled_purge_at; new_deadline:=NEW.scheduled_purge_at;
  old_purged:=OLD.purged_at; new_purged:=NEW.purged_at;
  old_template:=OLD.template_id; new_template:=NEW.template_id;
 END IF;
 IF (new_deleted IS NOT NULL OR new_purged IS NOT NULL) AND NEW.published THEN
  RAISE EXCEPTION 'Restore this website before publishing' USING ERRCODE='23514';
 END IF;
 IF old_deleted IS NULL THEN RETURN NEW; END IF;
 content_changed:=old_doc IS DISTINCT FROM new_doc OR old_template IS DISTINCT FROM new_template;
 IF OLD.subdomain IS DISTINCT FROM NEW.subdomain THEN
  RAISE EXCEPTION 'Deleted website addresses remain reserved' USING ERRCODE='23514';
 END IF;
 IF TG_TABLE_NAME='business_websites' THEN
  IF OLD.name IS DISTINCT FROM NEW.name THEN
   RAISE EXCEPTION 'Restore this website before editing' USING ERRCODE='23514';
  END IF;
 END IF;
 IF new_deleted IS NULL THEN
  IF old_purged IS NOT NULL OR old_deadline IS NULL OR old_deadline<=now() OR NEW.published OR content_changed OR new_purged IS NOT NULL THEN
   RAISE EXCEPTION 'This website is no longer recoverable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF old_deleted IS DISTINCT FROM new_deleted OR old_deadline IS DISTINCT FROM new_deadline THEN
  RAISE EXCEPTION 'The website recovery deadline cannot be changed' USING ERRCODE='23514';
 END IF;
 IF old_purged IS NOT NULL AND new_purged IS DISTINCT FROM old_purged THEN
  RAISE EXCEPTION 'Permanently removed websites cannot be restored' USING ERRCODE='23514';
 END IF;
 IF content_changed OR old_purged IS DISTINCT FROM new_purged THEN
  IF old_purged IS NOT NULL OR new_purged IS NULL OR old_deadline IS NULL OR old_deadline>now() OR new_doc<>'{}'::jsonb OR new_template<>'' THEN
   RAISE EXCEPTION 'Restore this website before editing' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS website_lifecycle_guard ON business_profiles;
CREATE TRIGGER website_lifecycle_guard BEFORE UPDATE ON business_profiles FOR EACH ROW EXECUTE FUNCTION protect_deleted_website();
DROP TRIGGER IF EXISTS website_lifecycle_guard ON business_websites;
CREATE TRIGGER website_lifecycle_guard BEFORE UPDATE ON business_websites FOR EACH ROW EXECUTE FUNCTION protect_deleted_website();

-- Website rows and website_subdomains are deliberate tombstones after purge.
-- Keeping them prevents old customer links or retained aliases showing another tenant.
-- No media is removed here: uploads currently belong to an organization, not a site,
-- and may be shared by invoices, profiles, or other websites.

-- Account follow-ups must not ask customers to publish or upgrade a deleted site.
DO $$ BEGIN IF to_regclass('public.lifecycle_current') IS NOT NULL THEN EXECUTE $view$
CREATE OR REPLACE VIEW lifecycle_current AS
SELECT o.id organization_id,COALESCE(NULLIF(b.display_name,''),o.name,'Business account') business_name,lower(owner.email) recipient,
 CASE WHEN EXISTS(SELECT 1 FROM custom_clients cc WHERE cc.organization_id=o.id) THEN 'MANAGED'
 WHEN b.website_deleted_at IS NULL AND b.website_purged_at IS NULL AND b.published=true AND COALESCE(b.custom_domain,'')<>'' AND b.custom_domain_verified=true THEN 'COMPLETE'
 WHEN ((b.website_deleted_at IS NULL AND b.website_purged_at IS NULL AND b.published=true) OR EXISTS(SELECT 1 FROM business_websites w WHERE w.organization_id=o.id AND w.published=true AND w.deleted_at IS NULL AND w.purged_at IS NULL)) AND(COALESCE(b.custom_domain,'')<>'' OR EXISTS(SELECT 1 FROM domain_assets d WHERE d.organization_id=o.id AND d.expires_at>now())) THEN 'CONNECT_DOMAIN'
 WHEN (b.website_deleted_at IS NULL AND b.website_purged_at IS NULL AND b.published=true) OR EXISTS(SELECT 1 FROM business_websites w WHERE w.organization_id=o.id AND w.published=true AND w.deleted_at IS NULL AND w.purged_at IS NULL) THEN 'FREE_DOMAIN'
 WHEN EXISTS(SELECT 1 FROM business_websites w WHERE w.organization_id=o.id AND w.deleted_at IS NULL AND w.purged_at IS NULL) OR (b.website_deleted_at IS NULL AND b.website_purged_at IS NULL AND (COALESCE(b.website_template_id,'')<>'' OR COALESCE(b.website_document,'{}'::jsonb)<>'{}'::jsonb)) THEN 'DRAFT' ELSE 'NO_SITE' END stage,
 EXISTS(SELECT 1 FROM domain_assets d WHERE d.organization_id=o.id AND d.expires_at>now()) OR COALESCE(b.custom_domain,'')<>'' has_domain
FROM organizations o LEFT JOIN business_profiles b ON b.organization_id=o.id
LEFT JOIN LATERAL(SELECT COALESCE(NULLIF(u.email,''),NULLIF(m.email,'')) email FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.organization_id=o.id AND m.role='owner' AND m.active=true AND to_jsonb(u)->>'disabled_at' IS NULL AND to_jsonb(u)->>'deleted_at' IS NULL ORDER BY m.created_at,m.id LIMIT 1)owner ON true
WHERE COALESCE(o.slug,'')<>'demo' AND COALESCE(to_jsonb(o)->>'is_demo','false')<>'true' AND EXISTS(SELECT 1 FROM organization_members registered JOIN users active_user ON active_user.id=registered.user_id WHERE registered.organization_id=o.id AND registered.role='owner' AND registered.active=true AND to_jsonb(active_user)->>'disabled_at' IS NULL AND to_jsonb(active_user)->>'deleted_at' IS NULL);
$view$; END IF; END $$;
