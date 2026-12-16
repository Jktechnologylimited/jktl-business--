import type { Query } from "@/lib/domains/model";
import { draftId } from "./model";
import { subdomainFormatError } from "@/lib/subdomain";
import { allocateSubdomain } from "@/lib/subdomain-allocation";

/** Existing and new accounts use the same users, memberships, sites and sessions.
 * Lock the invitation before creating anything. All tenant/site creation, token
 * consumption and the audit write commit together, or the entire statement rolls back. */
export async function claimWebsite(
  q: Query,
  input: {
    hash: string;
    revision: number;
    subdomain: string;
    siteId: string;
    userId: string;
    organizationId: string;
    passwordHash: string | null;
  },
) {
  const site = draftId(input.siteId),
    user = draftId(input.userId),
    org = draftId(input.organizationId);
  const slug =
      typeof input.subdomain === "string"
        ? input.subdomain.trim().toLowerCase()
        : "",
    error = subdomainFormatError(slug);
  if (error) throw Error(error);
  if (
    !/^[a-f0-9]{64}$/.test(input.hash) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 0
  )
    throw Error("This invitation is unavailable. Request a new one from JKTL.");
  const write = (accountSlug: string | null) => q(
    `WITH eligible AS MATERIALIZED (
 SELECT d.* FROM client_website_drafts d JOIN admin_users a ON a.id=d.created_by
 WHERE d.invite_hash=$1 AND d.revision=$2 AND d.state='INVITED' AND d.invite_expires_at>now()
 AND a.role='owner' AND a.disabled_at IS NULL AND a.staff_revoked_at IS NULL
 AND (($3::text IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users u WHERE lower(u.email)=d.owner_email))
 OR ($3::text IS NULL AND EXISTS(SELECT 1 FROM users u JOIN organization_members m ON m.user_id=u.id WHERE u.id=$4 AND lower(u.email)=d.owner_email AND m.organization_id=$5 AND m.active=true AND m.role='owner')))
 FOR UPDATE OF d
), new_user AS (
 INSERT INTO users(id,name,email,password_hash,phone,avatar_url)
 SELECT $4,owner_name,owner_email,$3,phone,NULL FROM eligible WHERE $3::text IS NOT NULL RETURNING id
), new_org AS (
 INSERT INTO organizations(id,name,slug)
 SELECT $5,e.business_name,$8 FROM eligible e JOIN new_user u ON true RETURNING id
), new_profile AS (
 INSERT INTO business_profiles(organization_id,business_type,display_name,subdomain,phone,email,address,city,state,logo_url)
 SELECT o.id,e.business_type,e.business_name,'',e.phone,COALESCE(e.document->'contactDetails'->>'email',''),COALESCE(e.document->'contactDetails'->>'address',''),COALESCE(e.document->'contactDetails'->>'city',''),COALESCE(e.document->'contactDetails'->>'state',''),COALESCE(e.document->>'logoUrl','') FROM new_org o CROSS JOIN eligible e RETURNING organization_id
), new_member AS (
 INSERT INTO organization_members(organization_id,user_id,name,email,role,title,active)
 SELECT o.id,u.id,e.owner_name,e.owner_email,'owner','Owner',true FROM new_org o CROSS JOIN new_user u CROSS JOIN eligible e RETURNING user_id
), new_infra AS (
 INSERT INTO infrastructure_accounts(organization_id,renewal_date)
 SELECT id,CURRENT_DATE+interval '1 year' FROM new_org RETURNING organization_id
), new_site AS (
 INSERT INTO business_websites(id,organization_id,name,subdomain,template_id,document,published)
 SELECT $6,$5,e.business_name,$7,e.template_id,e.document,false FROM eligible e
 WHERE $3::text IS NULL OR EXISTS(SELECT 1 FROM new_profile) AND EXISTS(SELECT 1 FROM new_member) AND EXISTS(SELECT 1 FROM new_infra)
 RETURNING id,organization_id
), accepted AS (
 UPDATE client_website_drafts d SET state='CLAIMED',claimed_at=now(),claimed_by=$4,organization_id=s.organization_id,site_id=s.id,
 preview_hash=NULL,preview_token=NULL,preview_expires_at=NULL,preview_expiration_mode='never',preview_revoked_at=now(),preview_updated_at=now(),invite_hash=NULL,invite_expires_at=NULL,updated_at=now()
 FROM new_site s WHERE d.id IN(SELECT id FROM eligible) AND d.state='INVITED' RETURNING d.id,d.organization_id,d.site_id
), logged AS (
 INSERT INTO distribution_audit(actor_id,event,detail) SELECT $4::text,'CLIENT_WEBSITE_ACCEPTED',jsonb_build_object('draft',id,'organization',organization_id,'site',site_id) FROM accepted RETURNING id
) SELECT a.organization_id,a.site_id,$4::uuid user_id FROM accepted a WHERE EXISTS(SELECT 1 FROM logged)`,
    [input.hash, input.revision, input.passwordHash, user, org, site, slug, accountSlug],
  );
  let rows: Record<string, unknown>[];
  if (input.passwordHash !== null) {
    const draft = (await q(
      `SELECT d.business_name,d.business_type,d.document->'contactDetails'->>'city' city,d.document->'contactDetails'->>'state' state
       FROM client_website_drafts d JOIN admin_users a ON a.id=d.created_by
       WHERE d.invite_hash=$1 AND d.revision=$2 AND d.state='INVITED' AND d.invite_expires_at>now()
       AND a.role='owner' AND a.disabled_at IS NULL AND a.staff_revoked_at IS NULL`,
      [input.hash, input.revision],
    ))[0];
    if (!draft) throw Error("This invitation is unavailable or expired. Request a new one from JKTL.");
    // This account's only website is the explicitly chosen site below. Leave
    // the unused primary profile unpublished without claiming a second host.
    ({ value: rows } = await allocateSubdomain(q, {
      name: String(draft.business_name),
      businessType: String(draft.business_type),
      city: String(draft.city || ""),
      state: String(draft.state || ""),
    }, write, { retryAddressConflicts: false }));
  } else {
    rows = await write(null);
  }
  if (!rows[0])
    throw Error(
      "This invitation is unavailable, expired or belongs to a different account. Sign in with the invited email or request a new invitation.",
    );
  return {
    userId: String(rows[0].user_id),
    organizationId: String(rows[0].organization_id),
    siteId: String(rows[0].site_id),
  };
}
