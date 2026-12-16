"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { query } from "@/lib/custom/service";
import { authRateLimit } from "@/lib/security/auth-rate-limit";
import * as store from "@/lib/client-websites/store";
import * as service from "@/lib/client-websites/service";
import { failureMessage, type DraftInput, type PreviewSettingsInput } from "@/lib/client-websites/model";

const refresh = () => revalidatePath("/admin/client-websites");
export async function createClientWebsiteAction(input: DraftInput) {
  try {
    const actor = await service.websiteOwner();
    await authRateLimit(actor.id, "client-website-create", 20, 3600);
    const id = await store.createDraft(query, actor.id, input);
    refresh();
    return { ok: true as const, id };
  } catch (e) {
    return { ok: false as const, error: failureMessage(e) };
  }
}
export async function saveClientWebsiteAction(
  id: string,
  revision: number,
  input: DraftInput,
  document: unknown,
) {
  try {
    const actor = await service.websiteOwner();
    await store.saveDraft(query, actor.id, id, revision, input, document);
    refresh();
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: failureMessage(e) };
  }
}
export async function createClientPreviewAction(id: string, settings?: PreviewSettingsInput) {
  try {
    const result = await service.newPreview(id, settings);
    refresh();
    return { ok: true as const, ...result };
  } catch (e) {
    return { ok: false as const, error: failureMessage(e) };
  }
}
export async function revokeClientPreviewAction(id: string) {
  try {
    const preview=await service.managePreview(id,"revoke");
    refresh();
    return { ok: true as const,preview };
  } catch (e) {
    return { ok: false as const, error: failureMessage(e) };
  }
}
export async function getClientPreviewAction(id:string) {
  try{return {ok:true as const,preview:await service.previewInfo(id)};}
  catch(e){return {ok:false as const,error:failureMessage(e)};}
}
export async function updateClientPreviewExpirationAction(id:string, settings:PreviewSettingsInput) {
  try{const preview=await service.managePreview(id,"expiration",settings);refresh();return {ok:true as const,preview};}
  catch(e){return {ok:false as const,error:failureMessage(e)};}
}
export async function reactivateClientPreviewAction(id:string, settings?:PreviewSettingsInput) {
  try{const preview=await service.managePreview(id,"reactivate",settings);refresh();return {ok:true as const,preview};}
  catch(e){return {ok:false as const,error:failureMessage(e)};}
}
export async function regenerateClientPreviewAction(id:string, settings?:PreviewSettingsInput) {
  try{const preview=await service.managePreview(id,"rotate",settings);refresh();return {ok:true as const,preview,url:preview.url};}
  catch(e){return {ok:false as const,error:failureMessage(e)};}
}
export async function inviteClientWebsiteOwnerAction(
  id: string,
  revision: number,
) {
  try {
    await service.sendInvitation(id, revision);
    refresh();
    return { ok: true as const };
  } catch (e) {
    refresh();
    return { ok: false as const, error: failureMessage(e) };
  }
}
export async function revokeClientWebsiteInvitationAction(id: string) {
  try {
    const actor = await service.websiteOwner();
    await store.revokeInvitation(query, actor.id, id);
    refresh();
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: failureMessage(e) };
  }
}
/** Reconcile an existing order only; this never creates a quote or a charge. */
export async function checkClientWebsitePaymentAction(id: string) {
  try {
    const actor = await service.websiteOwner();
    await store.ownerDraft(query, actor.id, id);
    const payment = await store.existingDraftPayment(query, actor.id, id);
    if (!payment) throw Error("The draft has no existing payment to check.");
    const { reconcileSalesPaymentAction } = await import("@/lib/actions/sales-actions");
    const result = await reconcileSalesPaymentAction(payment.lead_id);
    refresh();
    return result;
  } catch (e) {
    return { ok: false as const, error: failureMessage(e) };
  }
}
export async function checkInvitedWebsiteAddressAction(
  token: string,
  slug: string,
) {
  try {
    return {
      ok: true as const,
      ...(await service.availableAddress(token, slug)),
    };
  } catch (e) {
    return { ok: false as const, error: failureMessage(e) };
  }
}
export async function acceptClientWebsiteAction(
  token: string,
  input: {
    password?: string;
    confirmPassword?: string;
    subdomain: string;
    organizationId?: string;
    consent: boolean;
  },
) {
  try {
    if (input?.consent !== true)
      throw Error("Check the confirmation before accepting your website.");
    const h = await headers(),
      ip = (h.get("x-vercel-forwarded-for") || h.get("x-real-ip") || "unknown")
        .split(",")[0]
        .trim()
        .slice(0, 64);
    await authRateLimit(ip, "client-website-accept-ip", 30, 900);
    const result = await service.acceptWebsite(token, input);
    revalidatePath("/business/website");
    refresh();
    return { ok: true as const, ...result };
  } catch (e) {
    return { ok: false as const, error: failureMessage(e) };
  }
}
