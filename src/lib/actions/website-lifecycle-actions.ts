"use server";

import { revalidatePath } from "next/cache";
import { deleteWebsite, restoreWebsite, unpublishWebsite } from "@/lib/websites/lifecycle";
import { getBusinessProfile } from "@/lib/db/organizations";
import type { ActionResult } from "./types";
import type { BusinessProfile } from "@/lib/types";

export async function changeWebsiteLifecycleAction(input: {
  siteId: string;
  operation: "unpublish" | "delete" | "restore";
  confirmation?: string;
}): Promise<ActionResult<{ profile: BusinessProfile | null }>> {
  try {
    if (!input || !["unpublish", "delete", "restore"].includes(input.operation))
      throw Error("Choose a valid website action.");
    const changed = input.operation === "delete"
      ? await deleteWebsite({ siteId: input.siteId, confirmation: input.confirmation || "" })
      : input.operation === "restore"
        ? await restoreWebsite(input.siteId)
        : await unpublishWebsite(input.siteId);
    revalidatePath("/business/website", "layout");
    revalidatePath("/business/website/deleted");
    if (changed.subdomain) revalidatePath("/sites/" + changed.subdomain, "layout");
    // Public tenant routes remain dynamic and aliases resolve fresh state.
    // Refresh the client store's primary profile without clearing other business data.
    const profile = changed.siteId === "primary" ? await getBusinessProfile(changed.organizationId) : null;
    return { ok: true, data: { profile } };
  } catch (error) {
    const message = error instanceof Error && /^(Only |Choose |Type |The website |Website not found)/.test(error.message)
      ? error.message
      : "Could not update this website. Refresh and try again, or contact support.";
    return { ok: false, error: message };
  }
}
