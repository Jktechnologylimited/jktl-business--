import "server-only";
import { put, del } from "@vercel/blob";
import { getSql } from "@/lib/db/client";
import { requireSession } from "@/lib/session";
import { getEntitlement } from "@/lib/db/entitlements";
import { authRateLimit } from "@/lib/security/auth-rate-limit";
import { optimizeWebsiteImage } from "./image";
import { WebsiteMediaError, websiteId, imageAlt } from "./model";
import * as store from "./store";

const query: store.MediaQuery = (text, params = []) => getSql().query(text, params);

function configured() {
  if (!process.env.BLOB_READ_WRITE_TOKEN)
    throw new WebsiteMediaError("Image storage is temporarily unavailable. Please try again later or contact the JKTL team.");
}

function ownPath(reservation: store.MediaReservation): boolean {
  return reservation.pathname === `website-media/${reservation.organizationId}/${reservation.id}.webp`;
}

async function cleanFailedReservation(reservation: store.MediaReservation) {
  if (!ownPath(reservation)) throw Error("Invalid website media reservation pathname.");
  if (!(await store.failWebsiteImage(query, reservation))) return false;
  // Only a server-generated, ledger-owned failed key is ever removed. Customer
  // supplied URLs and ready media are never passed to Blob deletion.
  await del(reservation.pathname);
  await store.releaseFailedReservation(query, reservation);
  return true;
}

export async function uploadWebsiteImage(formData: FormData) {
  const actor = await requireSession();
  if (!(formData instanceof FormData)) throw new WebsiteMediaError("Choose an image to upload.");
  const siteId = websiteId(formData.get("siteId"));
  const alt = imageAlt(formData.get("alt"));
  await store.authorizeWebsiteMedia(query, actor, siteId);
  await authRateLimit(actor.userId, "website-image-upload", 30, 3600);
  configured();
  const file = formData.get("file");
  if (!(file instanceof Blob) || formData.getAll("file").length !== 1)
    throw new WebsiteMediaError("Choose a JPG, PNG or WebP image to upload.");
  const optimized = await optimizeWebsiteImage(file);
  const access = await getEntitlement(actor.organizationId);
  const id = crypto.randomUUID();
  const pathname = `website-media/${actor.organizationId}/${id}.webp`;
  const reservation = await store.reserveWebsiteImage(query, actor, {
    siteId, id, pathname, alt, sizeBytes: optimized.bytes.length, width: optimized.width, height: optimized.height,
    unlimited: access.entitled && access.source !== "website_plan", limitBytes: access.storageBytes,
  });
  let putCompleted = false;
  try {
    const blob = await put(pathname, optimized.bytes, { access: "public", contentType: optimized.mime, addRandomSuffix: false, allowOverwrite: false });
    putCompleted = true;
    const url = new URL(blob.url);
    if (blob.pathname !== pathname || url.protocol !== "https:" || !/^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/i.test(url.hostname) || url.pathname !== `/${pathname}`)
      throw Error("Unexpected image storage response.");
    return await store.finishWebsiteImage(query, actor, siteId, id, blob.url);
  } catch (error) {
    try {
      if (putCompleted) await cleanFailedReservation(reservation);
      else await store.failWebsiteImage(query, reservation);
    }
    catch { console.error("Website image cleanup is pending; its storage reservation is retained."); }
    if (error instanceof WebsiteMediaError) throw error;
    throw new WebsiteMediaError("The image upload could not be confirmed. Check your image library before uploading again.");
  }
}

export async function availableWebsiteImages(site: string) {
  const actor = await requireSession();
  return store.listWebsiteImages(query, actor, websiteId(site));
}

/** Bounded maintenance for failed or interrupted uploads. Never touches ready
 * assets, including images shared by multiple website documents. */
export async function cleanupWebsiteMediaReservations(limit = 25) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { cleaned: 0, pending: 0 };
  const reservations = await store.expiredWebsiteReservations(query, Math.max(1, Math.min(100, Math.floor(limit) || 25)));
  let cleaned = 0;
  for (const reservation of reservations) {
    try { if (await cleanFailedReservation(reservation)) cleaned++; }
    catch { console.error("Website image reservation cleanup will be retried."); }
  }
  return { cleaned, pending: reservations.length - cleaned };
}
