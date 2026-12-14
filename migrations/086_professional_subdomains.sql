-- One namespace for current addresses AND retained aliases. No existing hostname is renamed.
ALTER TABLE website_subdomains ADD COLUMN IF NOT EXISTS is_alias boolean NOT NULL DEFAULT false;
ALTER TABLE website_subdomains ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
-- Refuse to guess or transfer ownership if a historical registry is inconsistent.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM business_profiles p WHERE p.subdomain<>'' AND NOT EXISTS(
   SELECT 1 FROM website_subdomains r WHERE r.subdomain=p.subdomain AND r.organization_id=p.organization_id AND r.site_id IS NULL AND NOT r.is_alias
 )) OR EXISTS(SELECT 1 FROM business_websites w WHERE w.subdomain<>'' AND NOT EXISTS(
   SELECT 1 FROM website_subdomains r WHERE r.subdomain=w.subdomain AND r.organization_id=w.organization_id AND r.site_id=w.id AND NOT r.is_alias
 )) THEN RAISE EXCEPTION 'Website address registry requires ownership review before migration'; END IF;
END $$;
ALTER TABLE website_subdomains DROP CONSTRAINT IF EXISTS website_subdomains_site_id_key;
DROP INDEX IF EXISTS website_primary_address;
CREATE UNIQUE INDEX IF NOT EXISTS website_primary_address ON website_subdomains(organization_id) WHERE site_id IS NULL AND NOT is_alias;
CREATE UNIQUE INDEX IF NOT EXISTS website_current_site_address ON website_subdomains(site_id) WHERE site_id IS NOT NULL AND NOT is_alias;
CREATE UNIQUE INDEX IF NOT EXISTS website_address_case_unique ON website_subdomains(lower(subdomain));
-- Unpublished account containers do not need to reserve a second public hostname.
ALTER TABLE business_profiles DROP CONSTRAINT IF EXISTS business_profiles_subdomain_key;
CREATE UNIQUE INDEX IF NOT EXISTS business_profiles_subdomain_key ON business_profiles(subdomain) WHERE subdomain<>'';

CREATE OR REPLACE VIEW website_subdomain_aliases AS
 SELECT subdomain,organization_id,site_id,created_at FROM website_subdomains WHERE is_alias;

CREATE TABLE IF NOT EXISTS website_address_changes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 site_id uuid,actor_id uuid NOT NULL,actor_kind text NOT NULL CHECK(actor_kind IN('owner','admin')),
 previous_subdomain text NOT NULL,new_subdomain text NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION claim_website_subdomain() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE site uuid; claimed text;
BEGIN
 IF TG_OP='DELETE' THEN
  IF TG_TABLE_NAME='business_websites' THEN DELETE FROM website_subdomains WHERE site_id=OLD.id;
  ELSE DELETE FROM website_subdomains WHERE organization_id=OLD.organization_id AND site_id IS NULL; END IF;
  RETURN OLD;
 END IF;
 IF TG_TABLE_NAME='business_websites' THEN site:=NEW.id; ELSE site:=NULL; END IF;
 -- Content saves and republishing do not revalidate or alter a legacy hostname.
 IF TG_OP='UPDATE' AND OLD.subdomain IS NOT DISTINCT FROM NEW.subdomain THEN RETURN NEW; END IF;
 IF COALESCE(NEW.subdomain,'')='' THEN
  IF TG_OP='UPDATE' AND COALESCE(OLD.subdomain,'')<>'' THEN
   RAISE EXCEPTION 'Choose a replacement website address before removing the old one' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.subdomain<>lower(NEW.subdomain) OR length(NEW.subdomain) NOT BETWEEN 3 AND 30
    OR NEW.subdomain !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
  RAISE EXCEPTION 'Choose a valid website address' USING ERRCODE='23514';
 END IF;
 IF NEW.subdomain=ANY(ARRAY['games','fantasy','demo','www','app','api','admin','business','accounts','mail','ftp','cdn','static','assets','blog','help','support','docs','status','dashboard','jktl','jktechnology','jktechnologylimited','jk-technology','login','signin','signup','auth','oauth','sso','account','billing','payment','payments','checkout','secure','security','abuse','email','webmail','autodiscover','autoconfig','imap','smtp','pop','ns1','ns2','root','localhost','admin-login','support-team']) OR NEW.subdomain LIKE 'jktl-%' THEN
  RAISE EXCEPTION 'That name is reserved' USING ERRCODE='23514';
 END IF;
 -- Row locks and the namespace's PK/unique indexes make the reservation authoritative.
 IF TG_OP='UPDATE' AND COALESCE(OLD.subdomain,'')<>'' THEN
  UPDATE website_subdomains SET is_alias=true WHERE subdomain=OLD.subdomain AND organization_id=OLD.organization_id AND site_id IS NOT DISTINCT FROM site;
 END IF;
 INSERT INTO website_subdomains(subdomain,organization_id,site_id,is_alias) VALUES(NEW.subdomain,NEW.organization_id,site,false)
 ON CONFLICT(subdomain) DO UPDATE SET is_alias=false
 WHERE website_subdomains.organization_id=excluded.organization_id AND website_subdomains.site_id IS NOT DISTINCT FROM excluded.site_id
 RETURNING subdomain INTO claimed;
 IF claimed IS NULL THEN RAISE EXCEPTION 'Website address is already in use' USING ERRCODE='23505'; END IF;
 RETURN NEW;
END $$;
-- Existing address triggers from migration073 now invoke the replacement function.
