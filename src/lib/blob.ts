import "server-only";
import { put, del } from "@vercel/blob";
import { getSql } from "@/lib/db/client";
import { getEntitlement } from "@/lib/db/entitlements";
import { releaseImageUsage } from "@/lib/db/storage";
import { optimizeWebsiteImage } from "@/lib/website-media/image";
import { WebsiteMediaError } from "@/lib/website-media/model";
import { reserveImageUpload, finishImageUpload, failWebsiteImage, releaseFailedReservation, type MediaReservation } from "@/lib/website-media/store";

export class StorageUploadError extends Error {}
export class StorageQuotaError extends StorageUploadError {
  constructor() { super("You've reached your storage allowance. Choose an existing image or review your plan in Settings → Billing."); this.name = "StorageQuotaError"; }
}
const query = (text: string, params: unknown[] = []) => getSql().query(text, params);

/** Exact JSON string matching checks saved references, including deleted sites
 * still inside their recovery period. Never return another tenant's data. */
async function inlineImageReferenced(url: string, organizationId?: string) {
  const result = await query(`SELECT (
   EXISTS(SELECT 1 FROM business_profiles p WHERE ($2::uuid IS NULL OR p.organization_id=$2) AND strpos(to_jsonb(p)::text,to_jsonb($1::text)::text)>0)
   OR EXISTS(SELECT 1 FROM business_websites w WHERE ($2::uuid IS NULL OR w.organization_id=$2) AND strpos(to_jsonb(w)::text,to_jsonb($1::text)::text)>0)
   OR EXISTS(SELECT 1 FROM products p WHERE ($2::uuid IS NULL OR p.organization_id=$2) AND strpos(to_jsonb(p)::text,to_jsonb($1::text)::text)>0)
   OR EXISTS(SELECT 1 FROM services s WHERE ($2::uuid IS NULL OR s.organization_id=$2) AND strpos(to_jsonb(s)::text,to_jsonb($1::text)::text)>0)
   OR EXISTS(SELECT 1 FROM sales s WHERE ($2::uuid IS NULL OR s.organization_id=$2) AND strpos(to_jsonb(s)::text,to_jsonb($1::text)::text)>0)
   OR EXISTS(SELECT 1 FROM invoices i WHERE ($2::uuid IS NULL OR i.organization_id=$2) AND strpos(to_jsonb(i)::text,to_jsonb($1::text)::text)>0)
   OR EXISTS(SELECT 1 FROM users u WHERE ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=$2 AND m.user_id=u.id)) AND u.avatar_url=$1)
   OR EXISTS(SELECT 1 FROM client_website_drafts d WHERE ($2::uuid IS NULL OR d.organization_id=$2) AND strpos(d.document::text,to_jsonb($1::text)::text)>0)
  ) AS referenced`, [url, organizationId || null]);
  return result[0]?.referenced === true;
}

async function cleanFailedUpload(reservation: MediaReservation) {
  if (!/^legacy-media\/[a-f0-9-]{36}\/(?:avatars|receipts|logos|covers|products|services)\/[a-f0-9-]{36}\.webp$/i.test(reservation.pathname) || !reservation.pathname.startsWith(`legacy-media/${reservation.organizationId}/`) || !reservation.pathname.endsWith(`/${reservation.id}.webp`)) throw Error("Invalid image reservation.");
  if (!await failWebsiteImage(query, reservation)) return;
  await del(reservation.pathname);
  await releaseFailedReservation(query, reservation);
}

/** Existing URLs remain readable. A fresh inline selection is decoded,
 * validated, optimized and persisted to object storage; it never falls back
 * to saving a new data URL in PostgreSQL. Existing authenticated callers keep
 * their current organization/role checks, including avatars and receipts. */
export async function persistImage(
  value: string | null | undefined,
  folder: "avatars" | "receipts" | "logos" | "covers" | "products" | "services",
  organizationId: string,
): Promise<string | null | undefined> {
  if (!value || !value.startsWith("data:")) return value;
  try {
    // Permit an unchanged pre-existing inline image without writing it again.
    const known = await query("SELECT 1 FROM image_uploads WHERE organization_id=$1 AND url=$2 LIMIT 1", [organizationId, value]);
    if (known.length || await inlineImageReferenced(value, organizationId)) return value;
    if (!process.env.BLOB_READ_WRITE_TOKEN) throw new StorageUploadError("Image storage is temporarily unavailable. Please contact the JKTL team; your existing images are preserved.");
    if (value.length > 4_194_400) throw new StorageUploadError("Choose a JPG, PNG or WebP image up to 3 MB.");
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) throw new StorageUploadError("Choose a valid JPG, PNG or WebP image.");
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.toString("base64") !== match[2]) throw new StorageUploadError("That image could not be read. Choose the file again.");
    const image = await optimizeWebsiteImage(new Blob([new Uint8Array(bytes)], { type: match[1] }));
    const access = await getEntitlement(organizationId), id = crypto.randomUUID();
    const pathname = `legacy-media/${organizationId}/${folder}/${id}.webp`;
    const reservation = await reserveImageUpload(query, { organizationId, id, pathname, sizeBytes: image.bytes.length, unlimited: access.entitled && access.source !== "website_plan", limitBytes: access.storageBytes, mime: image.mime, width: image.width, height: image.height });
    let putCompleted = false;
    try {
      const stored = await put(pathname, image.bytes, { access: "public", contentType: image.mime, addRandomSuffix: false, allowOverwrite: false });
      putCompleted = true;
      const url = new URL(stored.url);
      if (stored.pathname !== pathname || url.protocol !== "https:" || !/^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/i.test(url.hostname) || url.pathname !== "/"+pathname) throw Error("Unexpected image storage response.");
      await finishImageUpload(query, reservation, stored.url);
      return stored.url;
    } catch (error) {
      try {
        // A timed-out PUT may still finish. Keep its reservation until the
        // lease expires rather than deleting before a late write arrives.
        if (putCompleted) await cleanFailedUpload(reservation);
        else await failWebsiteImage(query, reservation);
      } catch { console.error("Image cleanup is pending; its storage reservation is retained."); }
      if (error instanceof WebsiteMediaError) throw error;
      throw new StorageUploadError("The image upload could not be confirmed. Please check your saved images before uploading again.");
    }
  } catch (error) {
    if (error instanceof StorageUploadError) throw error;
    if (error instanceof WebsiteMediaError) throw new StorageUploadError(error.message);
    if (["42P01", "42703"].includes(String((error as { code?: string })?.code))) throw new StorageUploadError("Image uploads need a database update. Please contact the JKTL team.");
    throw error;
  }
}

/** Removing an image from a record does not authorize destruction of a shared
 * public object. Ready hosted assets remain in their owner's storage ledger.
 * Only an unreferenced legacy inline ledger copy can be safely reclaimed. */
export async function releaseImage(url: string | null | undefined, organizationId: string): Promise<void> {
  if (!url || !url.startsWith("data:image/")) return;
  try {
    if (await inlineImageReferenced(url)) return;
    await releaseImageUsage(organizationId, url);
  } catch { console.error("Image reference cleanup will be retried; existing media was retained."); }
}

/** Retry cleanup of only server-generated failed/interrupted legacy uploads. */
export async function cleanupLegacyImageReservations(limit = 10) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { cleaned: 0, pending: 0 };
  const rows = await query(`UPDATE image_uploads SET state='failed' WHERE id IN(
   SELECT id FROM image_uploads WHERE website_id IS NULL AND blob_pathname LIKE 'legacy-media/%' AND quota_released_at IS NULL AND state IN('reserved','failed') AND reservation_expires_at<=now() ORDER BY created_at,id LIMIT $1
  ) AND state IN('reserved','failed') AND quota_released_at IS NULL RETURNING id,organization_id,blob_pathname`, [Math.max(1, Math.min(25, Math.floor(limit) || 10))]);
  let cleaned = 0;
  for (const row of rows) {
    try { await cleanFailedUpload({ id: String(row.id), organizationId: String(row.organization_id), pathname: String(row.blob_pathname) }); cleaned++; }
    catch { console.error("Image reservation cleanup will be retried."); }
  }
  return { cleaned, pending: rows.length-cleaned };
}
