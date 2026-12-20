import "server-only";
import { WebsiteMediaError, type MediaActor, type WebsiteImage } from "./model";

export type MediaQuery = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

// The site reference comes from the client; ownership always comes from the session.
const accessSql = `EXISTS(SELECT 1 FROM organization_members m
 WHERE m.organization_id=$1 AND m.user_id=$2 AND m.active=true AND m.role IN('owner','manager'))
 AND (EXISTS(SELECT 1 FROM business_profiles p WHERE $3='primary' AND p.organization_id=$1 AND p.website_deleted_at IS NULL AND p.website_purged_at IS NULL)
 OR EXISTS(SELECT 1 FROM business_websites w WHERE w.id::text=$3 AND w.organization_id=$1 AND w.deleted_at IS NULL AND w.purged_at IS NULL))`;

export async function authorizeWebsiteMedia(query: MediaQuery, actor: MediaActor, siteId: string): Promise<void> {
  const rows = await query(`SELECT 1 WHERE ${accessSql}`, [actor.organizationId, actor.userId, siteId]);
  if (!rows.length) throw new WebsiteMediaError("Only an owner or manager can manage images for an available website.");
}

export interface MediaReservation {
  id: string;
  organizationId: string;
  pathname: string;
}

export interface ImageUploadReservationInput {
  organizationId: string;
  id: string;
  pathname: string;
  sizeBytes: number;
  unlimited: boolean;
  limitBytes?: number;
  websiteId?: string;
  userId?: string;
  mime?: string;
  width?: number;
  height?: number;
  alt?: string;
}

/** Also used by existing authenticated avatar/receipt upload callers. Website
 * reservations add their membership and exact-site checks to the same update. */
export async function reserveImageUpload(query: MediaQuery, input: ImageUploadReservationInput): Promise<MediaReservation> {
  if (!Number.isSafeInteger(input.sizeBytes) || input.sizeBytes <= 0 || (input.limitBytes !== undefined && (!Number.isSafeInteger(input.limitBytes) || input.limitBytes < 0)))
    throw new WebsiteMediaError("The image size could not be verified. Please choose the image again.");
  const rows = await query(`WITH reserved AS(
   UPDATE infrastructure_accounts a SET storage_used_bytes=a.storage_used_bytes+$4::bigint
   WHERE a.organization_id=$1 AND ($5::boolean OR a.storage_used_bytes+$4::bigint<=COALESCE($6::bigint,a.storage_limit_bytes,52428800))
   AND ($3::text IS NULL OR (${accessSql})) RETURNING organization_id
  ) INSERT INTO image_uploads(id,organization_id,url,size_bytes,website_id,state,mime,width,height,alt,blob_pathname,reservation_expires_at)
  SELECT $7::uuid,organization_id,'',$4::bigint,$3,'reserved',$12,$8::integer,$9::integer,$10,$11,now()+interval '1 hour' FROM reserved RETURNING id`,
  [input.organizationId, input.userId ?? null, input.websiteId ?? null, input.sizeBytes, input.unlimited, input.limitBytes ?? null, input.id, input.width ?? null, input.height ?? null, input.alt ?? "", input.pathname, input.mime ?? null]);
  if (!rows.length) {
    if (input.websiteId)
      await authorizeWebsiteMedia(query, { organizationId: input.organizationId, userId: input.userId ?? "" }, input.websiteId);
    if (!(await query("SELECT 1 FROM infrastructure_accounts WHERE organization_id=$1", [input.organizationId])).length)
      throw new WebsiteMediaError("Storage is not ready for this account. Please contact the JKTL team.");
    throw new WebsiteMediaError("Your storage allowance is full. Remove unused files or choose a plan with more storage.");
  }
  return { id: input.id, organizationId: input.organizationId, pathname: input.pathname };
}

export async function reserveWebsiteImage(query: MediaQuery, actor: MediaActor, input: {
  siteId: string; id: string; pathname: string; sizeBytes: number; width: number; height: number; alt: string;
  unlimited: boolean; limitBytes?: number;
}): Promise<MediaReservation> {
  return reserveImageUpload(query, { ...input, organizationId: actor.organizationId, userId: actor.userId, websiteId: input.siteId, mime: "image/webp" });
}

function image(row: Record<string, unknown>): WebsiteImage {
  return { id: String(row.id), url: String(row.url), width: Number(row.width), height: Number(row.height), mime: "image/webp", alt: String(row.alt || "") };
}

export async function finishWebsiteImage(query: MediaQuery, actor: MediaActor, siteId: string, id: string, url: string): Promise<WebsiteImage> {
  const rows = await query(`UPDATE image_uploads SET url=$5,state='ready',reservation_expires_at=NULL
   WHERE organization_id=$1 AND id=$4::uuid AND website_id=$3 AND state='reserved' AND reservation_expires_at>now()
   AND ${accessSql} RETURNING id,url,width,height,mime,alt`,
  [actor.organizationId, actor.userId, siteId, id, url]);
  if (!rows[0]) throw new WebsiteMediaError("The website is no longer available for this upload. Reopen the editor and try again.");
  return image(rows[0]);
}

/** Finalizes a legacy upload without requiring a website to exist. Caller must
 * have authenticated the owning organization before reserving these bytes. */
export async function finishImageUpload(query: MediaQuery, reservation: MediaReservation, url: string): Promise<void> {
  const rows = await query(`UPDATE image_uploads SET url=$4,state='ready',reservation_expires_at=NULL
   WHERE id=$1::uuid AND organization_id=$2 AND blob_pathname=$3 AND website_id IS NULL
   AND state='reserved' AND reservation_expires_at>now() RETURNING id`, [reservation.id, reservation.organizationId, reservation.pathname, url]);
  if (!rows.length) throw new WebsiteMediaError("This image upload expired. Please try again.");
}

export async function listWebsiteImages(query: MediaQuery, actor: MediaActor, siteId: string): Promise<WebsiteImage[]> {
  await authorizeWebsiteMedia(query, actor, siteId);
  const rows = await query(`SELECT id,url,width,height,mime,alt FROM image_uploads WHERE organization_id=$1 AND website_id=$3 AND state='ready' AND ${accessSql} ORDER BY created_at DESC,id DESC LIMIT 100`, [actor.organizationId, actor.userId, siteId]);
  return rows.map(image);
}

export async function failWebsiteImage(query: MediaQuery, reservation: MediaReservation): Promise<boolean> {
  const rows = await query("UPDATE image_uploads SET state='failed' WHERE id=$1::uuid AND organization_id=$2 AND blob_pathname=$3 AND state IN('reserved','failed') AND quota_released_at IS NULL RETURNING id", [reservation.id, reservation.organizationId, reservation.pathname]);
  return rows.length > 0;
}

export async function releaseFailedReservation(query: MediaQuery, reservation: MediaReservation): Promise<void> {
  await query(`WITH freed AS(
   UPDATE image_uploads SET quota_released_at=now() WHERE id=$1::uuid AND organization_id=$2 AND blob_pathname=$3 AND state='failed' AND quota_released_at IS NULL RETURNING size_bytes
  ) UPDATE infrastructure_accounts SET storage_used_bytes=GREATEST(0,storage_used_bytes-(SELECT COALESCE(SUM(size_bytes),0) FROM freed)) WHERE organization_id=$2`, [reservation.id, reservation.organizationId, reservation.pathname]);
}

export async function expiredWebsiteReservations(query: MediaQuery, limit: number): Promise<MediaReservation[]> {
  const rows = await query(`UPDATE image_uploads SET state='failed' WHERE id IN(
   SELECT id FROM image_uploads WHERE website_id IS NOT NULL AND quota_released_at IS NULL
   AND state IN('reserved','failed') AND reservation_expires_at<=now() ORDER BY created_at,id LIMIT $1
  ) AND state IN('reserved','failed') AND quota_released_at IS NULL RETURNING id,organization_id,blob_pathname`, [limit]);
  return rows.map(row => ({ id: String(row.id), organizationId: String(row.organization_id), pathname: String(row.blob_pathname) }));
}
