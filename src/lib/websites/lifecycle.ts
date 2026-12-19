import "server-only";
import { query } from "@/lib/custom/service";
import { requireSession } from "@/lib/session";

export type WebsiteLifecycle = {
  siteId: string;
  name: string;
  subdomain: string;
  address: string;
  customDomain: string;
  published: boolean;
  deletedAt: string | null;
  scheduledPurgeAt: string | null;
  purgedAt: string | null;
  canRestore: boolean;
  activePaidPlan: boolean;
  billingUrl: string;
};
export type WebsiteLifecycleChange = {
  siteId: string;
  organizationId: string;
  subdomain: string;
  customDomain: string;
};

function siteIdentity(siteId: unknown) {
  if (typeof siteId !== "string" || (siteId !== "primary" && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(siteId)))
    throw Error("Choose a valid website.");
  return siteId;
}
async function websiteOwner() {
  const session = await requireSession();
  const member = await query("SELECT 1 FROM organization_members WHERE organization_id=$1 AND user_id=$2 AND active=true AND role='owner'", [session.organizationId, session.userId]);
  if (!member.length) throw Error("Only the business owner can manage website deletion and recovery.");
  return session;
}
const activeOwner = "EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=$1 AND m.user_id=$2::uuid AND m.active=true AND m.role='owner')";
function iso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function dto(row: Record<string, unknown>): WebsiteLifecycle {
  const customDomain = String(row.custom_domain || ""), subdomain = String(row.subdomain || "");
  return {
    siteId: String(row.site_id), name: String(row.name), subdomain, customDomain,
    address: customDomain && row.custom_domain_verified ? `https://${customDomain}` : subdomain ? `https://${subdomain}.jktl.com.ng` : "",
    published: Boolean(row.published), deletedAt: iso(row.deleted_at), scheduledPurgeAt: iso(row.scheduled_purge_at), purgedAt: iso(row.purged_at),
    canRestore: Boolean(row.can_restore), activePaidPlan: Boolean(row.active_paid_plan), billingUrl: "/business/settings?tab=infrastructure",
  };
}
const lifecycleRows = `SELECT 'primary'::text site_id,organization_id,display_name name,subdomain,published,custom_domain,custom_domain_verified,
 website_deleted_at deleted_at,website_scheduled_purge_at scheduled_purge_at,website_purged_at purged_at
 FROM business_profiles WHERE organization_id=$1
 UNION ALL
 SELECT id::text,organization_id,name,subdomain,published,''::text,false,deleted_at,scheduled_purge_at,purged_at FROM business_websites WHERE organization_id=$1`;
const activePaidPlan = `(EXISTS(SELECT 1 FROM website_plan_subscriptions p WHERE p.organization_id=$1 AND p.period_end>now())
 OR EXISTS(SELECT 1 FROM infrastructure_accounts i WHERE i.organization_id=$1 AND i.subscription_status IN('active','past_due')))`;

/** Private, uncached owner view. The paid-plan flag is a warning, never a cancellation. */
export async function websiteLifecycleInfo(siteId: string): Promise<WebsiteLifecycle> {
  siteIdentity(siteId);
  const session = await websiteOwner();
  const rows = await query(`WITH sites AS(${lifecycleRows}) SELECT sites.*,
  deleted_at IS NOT NULL AND purged_at IS NULL AND scheduled_purge_at>now() can_restore,
  ${activePaidPlan} active_paid_plan
  FROM sites WHERE site_id=$2`, [session.organizationId, siteId]);
  if (!rows[0]) throw Error("Website not found.");
  return dto(rows[0]);
}
export async function recentlyDeletedWebsites(): Promise<WebsiteLifecycle[]> {
  const session = await websiteOwner();
  const rows = await query(`WITH sites AS(${lifecycleRows}) SELECT sites.*,
  purged_at IS NULL AND scheduled_purge_at>now() can_restore,
  ${activePaidPlan} active_paid_plan
  FROM sites WHERE deleted_at IS NOT NULL AND purged_at IS NULL ORDER BY deleted_at DESC,site_id`, [session.organizationId]);
  return rows.map(dto);
}
function parts(siteId: string) {
  siteIdentity(siteId);
  const primary = siteId === "primary";
  return {
    primary, table: primary ? "business_profiles" : "business_websites",
    identity: primary ? "organization_id=$1" : "organization_id=$1 AND id=$3::uuid",
    deleted: primary ? "website_deleted_at" : "deleted_at",
    deletedBy: primary ? "website_deleted_by" : "deleted_by",
    deadline: primary ? "website_scheduled_purge_at" : "scheduled_purge_at",
    purged: primary ? "website_purged_at" : "purged_at",
    revision: primary ? "website_revision=website_revision+1" : "revision=revision+1,updated_at=now()",
    returning: primary ? "organization_id,subdomain,custom_domain,NULL::uuid site_id" : "organization_id,subdomain,''::text custom_domain,id site_id",
    name: primary ? "display_name" : "name",
  };
}
function changed(siteId: string, row: Record<string, unknown> | undefined): WebsiteLifecycleChange {
  if (!row) throw Error("The website changed, is unavailable, or you no longer have owner access. Refresh before trying again.");
  return { siteId, organizationId: String(row.organization_id), subdomain: String(row.subdomain || ""), customDomain: String(row.custom_domain || "") };
}

export async function unpublishWebsite(siteId: string): Promise<WebsiteLifecycleChange> {
  const p = parts(siteId), session = await websiteOwner();
  const rows = await query(`WITH changed AS(
   UPDATE ${p.table} SET published=false,${p.revision} WHERE ${p.identity} AND ${p.deleted} IS NULL AND ${p.purged} IS NULL AND ${activeOwner}
   RETURNING ${p.returning}
  ),logged AS(INSERT INTO website_lifecycle_events(organization_id,site_id,actor_id,event,detail)
   SELECT organization_id,site_id,$2::text,'UNPUBLISHED',jsonb_build_object('subdomain',subdomain) FROM changed RETURNING id)
  SELECT * FROM changed`, p.primary ? [session.organizationId, session.userId] : [session.organizationId, session.userId, siteId]);
  return changed(siteId, rows[0]);
}

export async function deleteWebsite(input: { siteId: string; confirmation: string }): Promise<WebsiteLifecycleChange> {
  const p = parts(input?.siteId), session = await websiteOwner();
  if (typeof input.confirmation !== "string" || !input.confirmation.trim() || input.confirmation.length > 200)
    throw Error("Type the website name to confirm deletion.");
  // Parameter 3 always represents the site UUID (null for primary); confirmation stays $4.
  const identity = p.primary ? "organization_id=$1 AND $3::uuid IS NULL" : p.identity;
  const rows = await query(`WITH changed AS(
   UPDATE ${p.table} SET published=false,${p.deleted}=now(),${p.deletedBy}=$2::text,${p.deadline}=now()+interval '30 days',${p.revision}
   WHERE ${identity} AND ${p.deleted} IS NULL AND ${p.purged} IS NULL AND ${p.name}=$4 AND ${activeOwner}
   RETURNING ${p.returning},${p.deadline} scheduled_purge_at
  ),logged AS(INSERT INTO website_lifecycle_events(organization_id,site_id,actor_id,event,detail)
   SELECT organization_id,site_id,$2::text,'DELETED',jsonb_build_object('subdomain',subdomain,'scheduledPurgeAt',scheduled_purge_at) FROM changed RETURNING id)
  SELECT * FROM changed`, [session.organizationId, session.userId, p.primary ? null : input.siteId, input.confirmation.trim()]);
  if (!rows.length) throw Error("Type the website name exactly, or refresh if this website has changed.");
  return changed(input.siteId, rows[0]);
}

/** Restores the same site as a private draft. Publishing remains a separate owner action. */
export async function restoreWebsite(siteId: string): Promise<WebsiteLifecycleChange> {
  const p = parts(siteId), session = await websiteOwner();
  const reservation = p.primary ? "r.site_id IS NULL" : `r.site_id=${p.table}.id`;
  const rows = await query(`WITH changed AS(
   UPDATE ${p.table} SET published=false,${p.deleted}=NULL,${p.deletedBy}=NULL,${p.deadline}=NULL,${p.revision}
   WHERE ${p.identity} AND ${p.deleted} IS NOT NULL AND ${p.purged} IS NULL AND ${p.deadline}>now() AND ${activeOwner}
   AND (COALESCE(subdomain,'')='' OR EXISTS(SELECT 1 FROM website_subdomains r WHERE r.subdomain=${p.table}.subdomain AND r.organization_id=$1 AND ${reservation} AND NOT r.is_alias))
   RETURNING ${p.returning}
  ),logged AS(INSERT INTO website_lifecycle_events(organization_id,site_id,actor_id,event,detail)
   SELECT organization_id,site_id,$2::text,'RESTORED',jsonb_build_object('subdomain',subdomain,'published',false) FROM changed RETURNING id)
  SELECT * FROM changed`, p.primary ? [session.organizationId, session.userId] : [session.organizationId, session.userId, siteId]);
  return changed(siteId, rows[0]);
}

/** Internal daily housekeeping. One atomic, bounded transaction; repeat runs are no-ops.
 * Keep tombstone rows, registered/custom domain configuration, billing and shared media.
 * Only the owned website document/template and strictly site-attributed view events are purged.
 */
export async function purgeDeletedWebsites(limit = 20): Promise<{ purged: number }> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw Error("Choose a cleanup batch between 1 and 100 websites.");
  const rows = await query(`WITH due AS(
   SELECT * FROM(
    SELECT organization_id,NULL::uuid site_id,website_scheduled_purge_at deadline FROM business_profiles WHERE website_deleted_at IS NOT NULL AND website_purged_at IS NULL AND website_scheduled_purge_at<=now()
    UNION ALL
    SELECT organization_id,id,scheduled_purge_at FROM business_websites WHERE deleted_at IS NOT NULL AND purged_at IS NULL AND scheduled_purge_at<=now()
   ) candidates ORDER BY deadline,organization_id,site_id NULLS FIRST LIMIT $1
  ),primary_purged AS(
   UPDATE business_profiles p SET website_document='{}'::jsonb,website_template_id='',published=false,website_purged_at=now(),website_revision=website_revision+1
   FROM due WHERE due.site_id IS NULL AND p.organization_id=due.organization_id AND p.website_deleted_at IS NOT NULL AND p.website_purged_at IS NULL AND p.website_scheduled_purge_at<=now()
   RETURNING p.organization_id,NULL::uuid site_id,p.subdomain
  ),additional_purged AS(
   UPDATE business_websites w SET document='{}'::jsonb,template_id='',published=false,purged_at=now(),revision=revision+1,updated_at=now()
   FROM due WHERE due.site_id=w.id AND w.organization_id=due.organization_id AND w.deleted_at IS NOT NULL AND w.purged_at IS NULL AND w.scheduled_purge_at<=now()
   RETURNING w.organization_id,w.id site_id,w.subdomain
  ),purged AS(SELECT * FROM primary_purged UNION ALL SELECT * FROM additional_purged),metrics AS(
   DELETE FROM website_metric_events e USING purged p WHERE e.organization_id=p.organization_id AND e.site_id IS NOT DISTINCT FROM p.site_id RETURNING e.event_id
  ),logged AS(
   INSERT INTO website_lifecycle_events(organization_id,site_id,actor_id,event,detail)
   SELECT organization_id,site_id,'system','PURGED',jsonb_build_object('subdomain',subdomain,'hostnamePolicy','reserved-tombstone','sharedMediaRetained',true) FROM purged RETURNING id
  ) SELECT count(*)::int purged FROM logged`, [limit]);
  return { purged: Number(rows[0]?.purged || 0) };
}
