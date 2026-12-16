import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { query } from "@/lib/custom/service";
import { requireAdminCapability } from "@/lib/admin-session";
import { authRateLimit } from "@/lib/security/auth-rate-limit";
import { getSession, startSession } from "@/lib/session";
import { hashPassword, validNewPassword } from "@/lib/db/auth";
import { getWebsiteTemplate } from "@/lib/website-templates";
import { addressSuggestions } from "@/lib/websites/model";
import { subdomainFormatError } from "@/lib/subdomain";
import { draftDocument, draftId, validToken, editWebsiteUrl, previewExpiry, previewStatus, type PreviewSettingsInput, type PreviewLinkInfo, type PreviewExpiration } from "./model";
import { claimWebsite } from "./claim";
import * as store from "./store";

export const capabilityHash = (raw: string) =>
  createHash("sha256").update(raw).digest("hex");
export function appOrigin() {
  return (
    process.env.NEXT_PUBLIC_APP_URL || "https://business.jktl.com.ng"
  ).replace(/\/$/, "");
}
export async function websiteOwner() {
  return requireAdminCapability("manage_client_websites");
}
function previewLink(row: Record<string, unknown>): PreviewLinkInfo {
  const date = (value: unknown): string | null => value ? (value instanceof Date ? value : new Date(String(value))).toISOString() : null;
  const expiresAt = date(row.preview_expires_at);
  const storedMode = row.preview_expiration_mode;
  const expiration: PreviewExpiration = !expiresAt ? "never" :
    ["7d","30d","60d","90d","custom"].includes(String(storedMode)) ? storedMode as PreviewExpiration : "custom";
  const status=previewStatus(row);
  const token = validToken(row.preview_token) && capabilityHash(row.preview_token)===row.preview_hash ? row.preview_token : null;
  return { status,expiration,expiresAt,url:token ? `${appOrigin()}/website-preview/${token}` : null,
    canReactivate:row.state!=="CLAIMED" && Boolean(row.preview_hash) && ["expired","revoked"].includes(status),
    handedOver:row.state==="CLAIMED",createdAt:date(row.preview_created_at),updatedAt:date(row.preview_updated_at),lastAccessedAt:date(row.preview_last_accessed_at) };
}
export async function previewInfo(id: string) {
  const actor=await websiteOwner();
  return previewLink(await store.ownerPreview(query,actor.id,id));
}
export async function newPreview(id: string, settings?: PreviewSettingsInput) {
  const actor = await websiteOwner();
  await authRateLimit(actor.id, "client-website-preview", 30, 3600);
  const expiresAt=previewExpiry(settings);
  const existing=await store.ownerPreview(query,actor.id,id);
  if(previewStatus(existing)==="active") {
    const preview=previewLink(existing);
    return {url:preview.url,preview};
  }
  if(previewStatus(existing)!=="not_created") throw Error("This preview already exists. Use Reactivate or Regenerate explicitly.");
  const token = randomBytes(32).toString("hex");
  const preview=previewLink(await store.createPreview(query,actor.id,id,capabilityHash(token),token,expiresAt,settings?.expiration));
  return {url:preview.url,preview};
}
export async function managePreview(id: string, operation: "expiration" | "revoke" | "reactivate" | "rotate", settings?: PreviewSettingsInput) {
  const actor=await websiteOwner();
  await authRateLimit(actor.id,"client-website-preview-manage",120,3600);
  let row: Record<string,unknown>;
  if(operation==="revoke")row=await store.revokePreview(query,actor.id,id);
  else {
    const expiry=previewExpiry(settings);
    if(operation==="expiration")row=await store.updatePreviewExpiration(query,actor.id,id,expiry,settings?.expiration);
    else if(operation==="reactivate")row=await store.reactivatePreview(query,actor.id,id,expiry,settings?.expiration);
    else if(operation==="rotate") {
      const token=randomBytes(32).toString("hex");
      row=await store.rotatePreview(query,actor.id,id,capabilityHash(token),token,expiry,settings?.expiration);
    } else throw Error("Check the preview action.");
  }
  return previewLink(row);
}
export async function sendInvitation(id: string, revision: number) {
  const actor = await websiteOwner();
  return sendInvitationForOwner(actor.id, id, revision);
}
/** Trusted queue entry. The same active-owner SQL gate, rate limit and delivery
 * state machine are used; this is not a separately exposed Server Action. */
export async function sendInvitationForOwner(actorId: string, id: string, revision: number) {
  await authRateLimit(actorId, "client-website-invites", 20, 86400);
  await authRateLimit(id, "client-website-invite", 3, 3600);
  const token = randomBytes(32).toString("hex"),
    hash = capabilityHash(token);
  const draft = await store.prepareInvitation(
    query,
    actorId,
    id,
    revision,
    hash,
  );
  const { sendClientWebsiteInvitationEmail } = await import("@/lib/email");
  const result = await sendClientWebsiteInvitationEmail({
    to: String(draft.owner_email),
    name: String(draft.owner_name),
    businessName: String(draft.business_name),
    url: `${appOrigin()}/website-invitation?token=${token}`,
    expiresAt: new Date(String(draft.invite_expires_at)).toISOString(),
    key: `client-website:${id}:${hash}`,
  });
  await store.invitationDelivery(
    query,
    actorId,
    id,
    hash,
    result.ok ? "ACCEPTED" : result.uncertain ? "UNKNOWN" : "FAILED",
  );
  if (!result.ok)
    throw Error(
      result.uncertain
        ? "Invitation delivery could not be confirmed. The client may have received it. Check email history or revoke the invitation before resending."
        : "Email delivery failed. Check email settings and send the invitation again.",
    );
}
export async function publicPreview(raw: string, requestIp?: string) {
  if (!validToken(raw)) return null;
  if(requestIp!==undefined) {
    try { await authRateLimit(requestIp.slice(0,64),"client-website-preview-read",120,60); }
    catch(error){if(error instanceof Error && error.message==="Too many requests. Please try again shortly.")return null;throw error;}
  }
  const row = await store.previewDraft(query, capabilityHash(raw));
  if (!row) return null;
  const template = getWebsiteTemplate(String(row.template_id));
  if (!template) return null;
  return {
    name: String(row.business_name),
    templateId: template.id,
    document: draftDocument(row.document),
  };
}
export async function publicInvitation(raw: string) {
  if (!validToken(raw)) return null;
  const row = await store.invitationDraft(query, capabilityHash(raw));
  if (!row || !getWebsiteTemplate(String(row.template_id))) return null;
  return row;
}
export async function invitationAccount() {
  const session = await getSession();
  if (!session) return null;
  const [users, organizations] = await Promise.all([
    query("SELECT id,email FROM users WHERE id=$1", [session.userId]),
    query(
      "SELECT o.id,o.name FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=$1 AND m.active=true AND m.role='owner' ORDER BY o.name,o.id",
      [session.userId],
    ),
  ]);
  return users[0]
    ? {
        userId: session.userId,
        email: String(users[0].email),
        currentOrganization: session.organizationId,
        organizations: organizations.map((o) => ({
          id: String(o.id),
          name: String(o.name),
        })),
      }
    : null;
}
export async function availableAddress(raw: string, requested: string) {
  if (!(await publicInvitation(raw)))
    throw Error("This invitation is unavailable or expired.");
  await authRateLimit(capabilityHash(raw), "client-website-address", 30, 60);
  if (typeof requested !== "string" || requested.length > 60)
    throw Error("Choose a valid website address.");
  const slug = requested.trim().toLowerCase(),
    error = subdomainFormatError(slug);
  if (error) return { available: false, error, suggestions: [] as string[] };
  const candidates = [slug, ...addressSuggestions(slug)];
  const rows = await query(
    "SELECT subdomain FROM website_subdomains WHERE subdomain=ANY($1::text[])",
    [candidates],
  );
  return {
    available: !rows.some((r) => r.subdomain === slug),
    error: "",
    suggestions: candidates
      .filter((s) => s !== slug && !rows.some((r) => r.subdomain === s))
      .slice(0, 4),
  };
}
export async function acceptWebsite(
  raw: string,
  input: {
    password?: string;
    confirmPassword?: string;
    subdomain: string;
    organizationId?: string;
  },
) {
  if (!validToken(raw))
    throw Error("This invitation is unavailable or expired.");
  await authRateLimit(capabilityHash(raw), "client-website-accept", 8, 900);
  const draft = await publicInvitation(raw);
  if (!draft)
    throw Error(
      "This invitation is unavailable or expired. Ask JKTL for a new invitation.",
    );
  draftDocument(draft.document);
  const account = await invitationAccount();
  if (account && account.email.toLowerCase() !== String(draft.owner_email))
    throw Error(
      "Your account uses a different email. Sign in with the invited email before accepting.",
    );
  let passwordHash: string | null = null,
    userId: string,
    organizationId: string;
  if (draft.account_exists) {
    if (!account)
      throw Error(
        "Sign in with the invited email before accepting this website.",
      );
    organizationId = draftId(
      input.organizationId || account.currentOrganization,
    );
    if (!account.organizations.some((o) => o.id === organizationId))
      throw Error("Your account must own the selected business workspace.");
    userId = account.userId;
  } else {
    if (account)
      throw Error(
        "Your account changed. Reload this invitation before accepting.",
      );
    if (
      !validNewPassword(input.password) ||
      input.password !== input.confirmPassword
    )
      throw Error(
        "Use at least 10 characters, at most 72 UTF-8 bytes, and matching passwords.",
      );
    passwordHash = await hashPassword(input.password);
    userId = randomUUID();
    organizationId = randomUUID();
  }
  const result = await claimWebsite(query, {
    hash: capabilityHash(raw),
    revision: Number(draft.revision),
    subdomain: input.subdomain,
    siteId: randomUUID(),
    userId,
    organizationId,
    passwordHash,
  });
  // A funded Sales handover uses the same account and site, then grants the
  // verified annual plan. An interrupted grant remains in its durable queue.
  try {
    const { activateSalesHandover } = await import("@/lib/sales/service");
    await activateSalesHandover(String(draft.id));
  } catch { /* Account acceptance remains valid; the saved activation job retries. */ }
  let sessionReady = true;
  try {
    await startSession(result.userId, result.organizationId);
  } catch {
    sessionReady = false;
  }
  return { href: editWebsiteUrl(result.siteId), sessionReady };
}
