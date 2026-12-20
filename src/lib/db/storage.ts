import "server-only";
import { getSql } from "./client";
import { hasFullAccess, getEntitlement } from "./entitlements";
import { computeStorageOverageKobo } from "@/lib/billing";

/**
 * Tracks and enforces the "Website & Hosting" storage quota — see
 * migration 005 for why this only measures image uploads (logos, avatars,
 * receipt photos) rather than every table's row growth: photos are the
 * dominant, owner-controllable driver of real storage cost, and plain CRM
 * rows are negligible next to them even for a busy business.
 */

export interface StorageUsage {
  usedBytes: number;
  hardCap?: boolean;
  limitBytes: number;
  /** What the *next* renewal would bill for the current overage, in kobo,
   * if usage stays exactly where it is — a live preview, not a charge that
   * has happened yet. 0 whenever there's no overage. See
   * `src/lib/db/storage-overage.ts` for where this actually gets charged. */
  overageKobo: number;
}

export async function getStorageUsage(orgId: string): Promise<StorageUsage> {
  const sql = getSql();
  const rows = await sql`
    SELECT storage_used_bytes, storage_limit_bytes FROM infrastructure_accounts WHERE organization_id = ${orgId}
  `;
  const row = rows[0];
  const usedBytes = Number(row?.storage_used_bytes ?? 0);
  const access = await getEntitlement(orgId);
  const limitBytes =
    access.storageBytes || Number(row?.storage_limit_bytes ?? 52_428_800);
  return {
    usedBytes,
    limitBytes,
    hardCap: access.source === "website_plan",
    overageKobo:
      access.source === "website_plan"
        ? 0
        : computeStorageOverageKobo(usedBytes, limitBytes),
  };
}

/**
 * True when uploading `additionalBytes` more would fit within the free
 * quota, OR the org has an active subscription (which lifts the quota
 * entirely — there's no separate "paid quota" ceiling right now, just
 * free-vs-unlimited). Checked before every image upload in `blob.ts`.
 */
export async function hasStorageQuota(
  orgId: string,
  additionalBytes: number,
): Promise<boolean> {
  const usage = await getStorageUsage(orgId);
  if (usage.usedBytes + additionalBytes <= usage.limitBytes) return true;
  // Storage beyond the free allowance is included with the AI receptionist
  // subscription, not a separate plan — see entitlements.ts.
  const access = await getEntitlement(orgId);
  if (access.source === "website_plan") return false;
  return hasFullAccess(orgId);
}

/** Records a newly-stored image (Blob-hosted or inline, either way costs
 * something real) and adds its size to the running usage counter. */
export async function recordImageUpload(
  orgId: string,
  url: string,
  sizeBytes: number,
): Promise<void> {
  const sql = getSql();
  await sql`INSERT INTO image_uploads (organization_id, url, size_bytes) VALUES (${orgId}, ${url}, ${sizeBytes})`;
  await sql`UPDATE infrastructure_accounts SET storage_used_bytes = storage_used_bytes + ${sizeBytes} WHERE organization_id = ${orgId}`;
}

/**
 * Releases a previously-recorded image (on replace or removal) — deletes
 * its tracking row(s) and subtracts their size from the usage counter,
 * floored at 0 so a bookkeeping mismatch can't push usage negative. Safe
 * to call for a URL that was never tracked (a pre-migration image, or one
 * that failed to record) — it just finds nothing and is a no-op.
 */
export async function releaseImageUsage(
  orgId: string,
  url: string,
): Promise<void> {
  if (!url) return;
  const sql = getSql();
  // Never release quota for a ready hosted object that remains in storage, a
  // pending reservation, or another website's managed library asset.
  await sql`WITH freed AS(
    DELETE FROM image_uploads i WHERE organization_id=${orgId} AND url=${url}
      AND url LIKE 'data:image/%' AND to_jsonb(i)->>'website_id' IS NULL
      AND to_jsonb(i)->>'blob_pathname' IS NULL AND COALESCE(to_jsonb(i)->>'state','ready')='ready'
    RETURNING size_bytes
  ) UPDATE infrastructure_accounts SET storage_used_bytes=GREATEST(0,storage_used_bytes-(SELECT COALESCE(sum(size_bytes),0) FROM freed)) WHERE organization_id=${orgId}`;
}
