import { subdomainFormatError } from "@/lib/subdomain";
type Query = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
export type RenameAddressInput = { organizationId: string; siteId: string; subdomain: string; previousSubdomain: string; actorId: string; admin?: boolean };

/** SQL rechecks authority and the expected old address in the same atomic write. */
export async function renameWebsiteAddress(query: Query, input: RenameAddressInput) {
  if (typeof input?.subdomain !== "string") throw Error("Choose a valid website address.");
  const slug = input.subdomain.trim().toLowerCase();
  const error = subdomainFormatError(slug);
  if (error) throw Error(error);
  if (typeof input.previousSubdomain !== "string" || input.previousSubdomain.length > 63 ||
    (input.siteId !== "primary" && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.siteId))) throw Error("Choose a valid website.");
  const authority = input.admin
    ? `EXISTS(SELECT 1 FROM admin_users WHERE id=$4 AND role='owner' AND disabled_at IS NULL)`
    : `EXISTS(SELECT 1 FROM organization_members WHERE organization_id=$1 AND user_id=$4 AND active=true AND role='owner')`;
  const primary = input.siteId === "primary";
  const table = primary ? "business_profiles" : "business_websites";
  const identity = primary ? "organization_id=$1" : "organization_id=$1 AND id=$5";
  const params: unknown[] = [input.organizationId, slug, input.previousSubdomain, input.actorId];
  if (!primary) params.push(input.siteId);
  const rows = await query(`WITH changed AS(
    UPDATE ${table} SET subdomain=$2,${primary ? "website_revision=website_revision+1" : "revision=revision+1,updated_at=now()"}
    WHERE ${identity} AND subdomain=$3 AND subdomain IS DISTINCT FROM $2 AND ${authority}
      AND to_jsonb(${table})->>'${primary ? "website_deleted_at" : "deleted_at"}' IS NULL
      AND to_jsonb(${table})->>'${primary ? "website_purged_at" : "purged_at"}' IS NULL
    RETURNING organization_id,subdomain${primary ? "" : ",id"}
  ), logged AS(
    INSERT INTO website_address_changes(organization_id,site_id,actor_id,actor_kind,previous_subdomain,new_subdomain)
    SELECT organization_id,${primary ? "NULL::uuid" : "id"},$4,'${input.admin ? "admin" : "owner"}',$3,subdomain FROM changed RETURNING id
  ) SELECT subdomain FROM changed`, params);
  if (!rows.length) throw Error("The website address changed or you do not have owner access. Refresh before trying again.");
  return { organizationId: input.organizationId, siteId: input.siteId, subdomain: String(rows[0].subdomain), previousSubdomain: input.previousSubdomain };
}
