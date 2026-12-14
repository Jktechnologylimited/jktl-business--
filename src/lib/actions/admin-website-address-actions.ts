"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/admin-session";
import { query } from "@/lib/custom/service";
import { authRateLimit } from "@/lib/security/auth-rate-limit";
import { subdomainCandidates, subdomainFormatError } from "@/lib/subdomain";
import { renameWebsiteAddress } from "@/lib/websites/rename";

const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

async function owner() {
  const actor = await requireAdminSession();
  if (actor.role !== "owner" || actor.disabled)
    throw Error("Only the JKTL account owner can change customer website addresses.");
  return actor;
}

async function target(organizationId: string, siteId: string) {
  if (!UUID.test(organizationId) || (siteId !== "primary" && !UUID.test(siteId)))
    throw Error("Website not found.");
  const rows = await query(
    siteId === "primary"
      ? "SELECT display_name AS name,subdomain FROM business_profiles WHERE organization_id=$1"
      : "SELECT name,subdomain FROM business_websites WHERE organization_id=$1 AND id=$2",
    siteId === "primary" ? [organizationId] : [organizationId, siteId],
  );
  if (!rows[0]) throw Error("Website not found.");
  return rows[0];
}

export async function listAdminWebsiteAddressesAction(organizationId: string) {
  const actor = await owner();
  if (!UUID.test(organizationId)) throw Error("Business not found.");
  await authRateLimit(actor.id, "admin-website-address-list", 60, 60);
  const rows = await query(
    `SELECT 'primary' AS id,display_name AS name,subdomain,published
     FROM business_profiles WHERE organization_id=$1
     UNION ALL
     SELECT id::text,name,subdomain,published
     FROM business_websites WHERE organization_id=$1`,
    [organizationId],
  );
  return rows.map((row) => ({
    id: String(row.id), name: String(row.name),
    subdomain: String(row.subdomain || ""), published: Boolean(row.published),
  }));
}

export async function checkAdminWebsiteAddressAction(
  organizationId: string, siteId: string, value: string,
) {
  const actor = await owner();
  await authRateLimit(actor.id, "admin-website-address-check", 60, 60);
  const site = await target(organizationId, siteId);
  if (typeof value !== "string" || value.length > 100)
    throw Error("Choose a valid website address.");
  const slug = value.trim().toLowerCase();
  const error = subdomainFormatError(slug);
  if (error) return { available: false, error, suggestions: [] as string[] };
  const names = subdomainCandidates(String(site.name));
  const taken = await query(
    "SELECT subdomain,organization_id,site_id FROM website_subdomains WHERE subdomain=ANY($1::text[])",
    [[slug, ...names]],
  );
  const claim = taken.find((row) => row.subdomain === slug);
  return {
    available: !claim || (claim.organization_id === organizationId &&
      (siteId === "primary" ? claim.site_id === null : claim.site_id === siteId)),
    error: "",
    suggestions: names.filter((name) => name !== slug && !taken.some((row) => row.subdomain === name)).slice(0, 5),
  };
}

export async function renameAdminWebsiteAddressAction(input: {
  organizationId: string; siteId: string; subdomain: string; previousSubdomain: string;
}) {
  try {
    const actor = await owner();
    await authRateLimit(actor.id, "admin-website-address-rename", 20, 86400);
    if (!input || typeof input.subdomain !== "string")
      throw Error("Choose a valid website address.");
    await target(input.organizationId, input.siteId);
    const result = await renameWebsiteAddress(query, { ...input, actorId: actor.id, admin: true });
    revalidatePath("/admin");
    revalidatePath("/business/website");
    if (result.previousSubdomain) revalidatePath("/sites/" + result.previousSubdomain, "layout");
    revalidatePath("/sites/" + result.subdomain, "layout");
    return { ok: true as const, subdomain: result.subdomain };
  } catch (error) {
    const code = (error as { code?: string })?.code;
    return {
      ok: false as const,
      error: code === "23505" ? "That address was just taken. Choose another name."
        : error instanceof Error && /^(Only|Website not found|Choose|Must|Lowercase|That name|The website)/.test(error.message)
          ? error.message : "Could not change this website address. Check your access and try again.",
    };
  }
}
