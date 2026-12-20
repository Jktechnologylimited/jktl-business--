"use server";

import { getBusinessProfile, updateBusinessProfile, updateWebsiteSettings } from "@/lib/db/organizations";
import { requireSession } from "@/lib/session";
import { persistImage, releaseImage, StorageUploadError } from "@/lib/blob";
import { websiteAccount } from "@/lib/websites/service";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "./types";
import type { BusinessProfile } from "@/lib/types";

export async function updateBusinessProfileAction(
  patch: Pick<BusinessProfile, "displayName" | "phone" | "email" | "address" | "city" | "state" | "countryCode">,
): Promise<ActionResult<BusinessProfile>> {
  try {
    const { organizationId } = await requireSession();
    const profile = await updateBusinessProfile(organizationId, patch);
    if (!profile) return { ok: false, error: "Business profile not found." };
    return { ok: true, data: profile };
  } catch (err) {
    console.error(err);
    return { ok: false, error: "Couldn't update your business details." };
  }
}

export interface WebsiteSettingsInput {
  subdomain: string;
  tagline: string;
  themeColor: string;
  /** A data URL for a newly-picked logo, an existing hosted URL to leave as
   * is, or null to remove the logo entirely. */
  logoUrl: string | null;
  /** Same shape as `logoUrl`, for the website hero's banner photo. */
  coverPhotoUrl: string | null;
  published: boolean;
  aboutText: string;
  instagramUrl: string;
  tiktokUrl: string;
  facebookUrl: string;
  snapchatUrl: string;
  fontPairId: string;
}

/**
 * Saves the public-website settings (tagline, brand color, logo,
 * publish toggle). Deliberately NOT routed through the offline-sync outbox
 * that every other mutation in this app uses. Address changes have a separate
 * owner-only action with confirmation, atomic reservation and redirect history.
 */
export async function updateWebsiteSettingsAction(input: WebsiteSettingsInput): Promise<ActionResult<BusinessProfile>> {
  try {
    const { organizationId } = await websiteAccount(true);
    const previous = await getBusinessProfile(organizationId);
    if (!previous) return { ok: false, error: "Business profile not found." };
    if (previous.websiteDeletedAt || previous.websitePurgedAt)
      return { ok: false, error: "Restore this website in Recently Deleted before editing its settings." };
    if (typeof input.subdomain !== "string" || input.subdomain.trim().toLowerCase() !== previous.subdomain)
      return { ok: false, error: "Use Change address in My websites to confirm a new address safely." };
    if (input.published && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(previous.subdomain))
      return { ok: false, error: "Choose a free website address in My websites before publishing." };

    // Publishing on a *.jktl.com.ng subdomain is free, full stop — it costs
    // nothing extra per business (one shared wildcard cert, one shared
    // deployment), so there's no subscription check here. The logo upload
    // just below is where the real gate is: storage past the free quota
    // needs a subscription (see StorageUploadError below), same as a 2nd+
    // team seat does in `addMemberAction`.
    const logoUrl = (await persistImage(input.logoUrl, "logos", organizationId)) ?? null;
    const coverPhotoUrl = (await persistImage(input.coverPhotoUrl, "covers", organizationId)) ?? null;

    const profile = await updateWebsiteSettings(organizationId, {
      subdomain: previous.subdomain,
      tagline: input.tagline.trim(),
      themeColor: input.themeColor,
      logoUrl,
      coverPhotoUrl,
      published: input.published,
      aboutText: input.aboutText.trim(),
      instagramUrl: input.instagramUrl.trim(),
      tiktokUrl: input.tiktokUrl.trim(),
      facebookUrl: input.facebookUrl.trim(),
      snapchatUrl: input.snapchatUrl.trim(),
      fontPairId: input.fontPairId,
    });
    if (!profile) return { ok: false, error: "The website address changed. Refresh before saving again." };

    if (previous?.logoUrl && previous.logoUrl !== logoUrl) void releaseImage(previous.logoUrl, organizationId);
    if (previous?.coverPhotoUrl && previous.coverPhotoUrl !== coverPhotoUrl) void releaseImage(previous.coverPhotoUrl, organizationId);
    revalidatePath("/business/website");
    if (profile.subdomain) revalidatePath(`/sites/${profile.subdomain}`, "layout");
    return { ok: true, data: profile };
  } catch (err) {
    if (err instanceof StorageUploadError) return { ok: false, error: err.message };
    console.error(err);
    return { ok: false, error: "Couldn't save your website settings." };
  }
}
