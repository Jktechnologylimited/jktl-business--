import "server-only";
import { randomBytes } from "node:crypto";
import type { Query } from "@/lib/domains/model";
import { cleanSubdomain, subdomainCandidates, subdomainFormatError, type SubdomainContext } from "@/lib/subdomain";

type AllocationContext = SubdomainContext & { name: string };
type AllocationOptions = {
  /** A manual website address in the same statement must fail unchanged. */
  retryAddressConflicts?: boolean;
};

function allocationConflict(error: unknown, retryAddressConflicts: boolean) {
  const failure = error as { code?: string; constraint?: string; message?: string } | null;
  if (failure?.code !== "23505") return false;
  if (failure.constraint === "organizations_slug_key") return true;
  return retryAddressConflicts && (
    ["business_profiles_subdomain_key", "business_websites_subdomain_key", "website_subdomains_pkey", "website_address_case_unique"].includes(failure.constraint || "") ||
    failure.message === "Website address is already in use"
  );
}

/** Allocate only while creating a new account/site. The supplied write must be
 * atomic: a registry collision rolls the entire attempt back before retrying.
 * UUID identity is separate from this readable, mutable public address. */
export async function allocateSubdomain<T>(
  q: Query,
  context: AllocationContext,
  write: (subdomain: string) => Promise<T>,
  options: AllocationOptions = {},
): Promise<{ subdomain: string; value: T }> {
  const candidates = subdomainCandidates(context.name, context);
  const occupied = await q(
    "SELECT subdomain FROM website_subdomains WHERE subdomain=ANY($1::text[]) UNION SELECT slug AS subdomain FROM organizations WHERE slug=ANY($1::text[])",
    [candidates],
  );
  const taken = new Set(occupied.map((row) => String(row.subdomain)));
  const tryCandidate = async (candidate: string) => {
    if (taken.has(candidate) || subdomainFormatError(candidate)) return null;
    try {
      return { subdomain: candidate, value: await write(candidate) };
    } catch (error) {
      if (!allocationConflict(error, options.retryAddressConflicts !== false)) throw error;
      taken.add(candidate);
      return null;
    }
  };
  for (const candidate of candidates) {
    const result = await tryCandidate(candidate);
    if (result) return result;
  }
  // Only unusually crowded names reach randomness; ordinary sites stay clean.
  const base = cleanSubdomain(context.name).slice(0, 23).replace(/-+$/, "");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await tryCandidate(`${base}-${randomBytes(3).toString("hex")}`);
    if (result) return result;
  }
  throw Error("Could not find an available website address. Try a different business name.");
}
