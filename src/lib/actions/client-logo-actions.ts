"use server";
import { requireAdminCapability } from "@/lib/admin-session";
import { getSql } from "@/lib/db/client";
import { authRateLimit } from "@/lib/security/auth-rate-limit";
import { normalizeClientLogo } from "@/lib/client-websites/logo";
import { saveClientLogo } from "@/lib/client-websites/logo-store";

export async function uploadClientLogoAction(form: FormData) {
  try {
    const actor = await requireAdminCapability("manage_client_websites");
    await authRateLimit(actor.id,"client-logo-upload",20,3600);
    const logo = await normalizeClientLogo(form.get("file"));
    const id = await saveClientLogo((text,params=[]) => getSql().query(text,params),actor.id,logo);
    return {ok:true as const,url:new URL(`/api/client-websites/logos/${id}`,process.env.NEXT_PUBLIC_APP_URL || "https://business.jktl.com.ng").href};
  } catch (error) {
    const message = error instanceof Error && /^(Choose |Logo |Only the platform owner|Too many requests)/.test(error.message)
      ? error.message : "Logo upload could not be completed. Please try again.";
    return {ok:false as const,error:message};
  }
}
