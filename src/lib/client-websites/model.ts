import {
  getWebsiteTemplate,
  parseWebsiteDocument,
  type WebsiteDocument,
} from "@/lib/website-templates";
import { subdomainFormatError } from "@/lib/subdomain";

export const businessTypes = [
  "general",
  "salon",
  "nail_tech",
  "lash_tech",
  "nail_lash_studio",
  "restaurant",
  "auto_parts",
  "building_materials",
  "plumbing",
  "personal_care",
  "gas",
  "filling_station",
  "wedding_events",
  "photographer",
  "videographer",
  "content_creator",
  "mens_health",
  "aesthetics",
  "elderly_care",
] as const;
export type DraftInput = {
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  businessType: string;
  subdomain: string;
  templateId: string;
  logoUrl?: string;
  businessEmail?: string;
  address?: string;
  city?: string;
  state?: string;
};
export type DraftCard = {
  id: string;
  business_name: string;
  owner_email: string;
  template_id: string;
  state: string;
  updated_at: string;
  invite_delivery: string;
  preview_active?: boolean;
  preview_status?: PreviewStatus;
  invite_expires_at?: string | null;
  site_published?: boolean;
};
export const WEBSITE_PROGRESS = [
  ["draft", "Drafts"], ["preview", "Preview ready"],
  ["invited", "Awaiting acceptance"], ["handed_over", "Handed over"],
  ["published", "Published"],
] as const;
export type WebsiteProgress = typeof WEBSITE_PROGRESS[number][0];
export type WebsiteProgressFilter = WebsiteProgress | "attention" | "";
export type WebsiteProgressCounts = Record<WebsiteProgress | "total" | "attention", number>;
export type ExistingWebsitePayment = {
  lead_id: string; public_id: string; status: string; activation_state: string;
  amount_kobo: string | number; risk_hold: boolean;
};
export function websiteProgressFilter(value: unknown): WebsiteProgressFilter {
  return value === "attention" || WEBSITE_PROGRESS.some(([id]) => id === value)
    ? value as WebsiteProgressFilter : "";
}
export function websiteProgress(draft: DraftCard): WebsiteProgress {
  if (draft.state === "CLAIMED") return draft.site_published ? "published" : "handed_over";
  if (draft.state === "INVITED") return "invited";
  return draft.preview_active ? "preview" : "draft";
}
export function websiteNextStep(draft: DraftCard, now = Date.now()): string {
  if (draft.state === "CLAIMED") return draft.site_published ? "Support the client and track renewals." : "The client can publish from their Business account.";
  if (draft.state === "INVITED") {
    if (draft.invite_delivery === "UNKNOWN") return "Check email history before replacing the invitation.";
    if (draft.invite_delivery === "SENDING") return "Check invitation delivery before sending again.";
    if (draft.invite_expires_at && new Date(draft.invite_expires_at).getTime() <= now) return "Revoke the expired invitation, then send a new one.";
    return "Waiting for the client to accept the invitation.";
  }
  return draft.preview_active ? "Share the preview and confirm the client’s approval." : "Finish editing, save and create a preview link.";
}
export type DraftDetail = DraftCard & {
  owner_name: string;
  phone: string;
  business_type: string;
  preferred_subdomain: string;
  document: WebsiteDocument;
  revision: number;
  preview_active: boolean;
  preview_expires_at: string | null;
  invite_expires_at: string | null;
  organization_id: string | null;
  site_id: string | null;
};
export function validToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}
export function draftId(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
  )
    throw Error("Choose a valid website draft.");
  return value;
}
function text(value: unknown, label: string, max: number, required = true) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim()) ||
    /[\u0000-\u001f]/.test(value)
  )
    throw Error(`Check ${label}.`);
  return value.trim();
}
export function draftInput(input: DraftInput): DraftInput {
  if (!input || typeof input !== "object")
    throw Error("Check the business details.");
  const businessName = text(input.businessName, "the business name", 120),
    ownerName = text(input.ownerName, "the owner name", 120);
  const email = text(input.email, "the owner email", 254).toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))
    throw Error("Check the owner email.");
  const subdomain = text(
      input.subdomain,
      "the website address",
      30,
    ).toLowerCase(),
    error = subdomainFormatError(subdomain);
  if (error) throw Error(error);
  if (!getWebsiteTemplate(input.templateId))
    throw Error("Choose an existing JKTL template.");
  if (!(businessTypes as readonly string[]).includes(input.businessType))
    throw Error("Choose a valid business type.");
  const businessEmail = text(input.businessEmail ?? "", "the public business email", 254, false).toLowerCase();
  if (businessEmail && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(businessEmail))
    throw Error("Check the public business email.");
  return {
    businessName,
    ownerName,
    email,
    phone: text(input.phone, "the phone number", 40, false),
    subdomain,
    templateId: input.templateId,
    businessType: input.businessType,
    logoUrl: text(input.logoUrl ?? "", "the logo image URL", 2000, false),
    businessEmail,
    address: text(input.address ?? "", "the public address", 300, false),
    city: text(input.city ?? "", "the city", 100, false),
    state: text(input.state ?? "", "the state", 100, false),
  };
}
/** These fields are intentionally public; the invitation's owner email is not included. */
export function draftIdentity(input: DraftInput) {
  return { brandName: input.businessName, logoUrl: input.logoUrl, email: input.businessEmail, phone: input.phone, address: input.address, city: input.city, state: input.state };
}
export function draftDocument(value: unknown) {
  const serialized = JSON.stringify(value);
  if (!serialized || serialized.length > 250_000)
    throw Error(
      "Website content is too large. Use image links instead of embedded files.",
    );
  return parseWebsiteDocument(value);
}
export function editWebsiteUrl(site: string) {
  return `/business/website/template?site=${draftId(site)}`;
}
export function failureMessage(error: unknown) {
  if ((error as { code?: string })?.code === "23505")
    return "That email or website address was just taken. Sign in if you already have an account, or choose another address and try again.";
  if (
    error instanceof Error &&
    /^(Check |Choose |Must be|Lowercase |That name|Website content|Website draft|This invitation|This preview|The preview|The draft|Only the platform owner|Images must|Unsupported website|Please check|Too many requests|Use at least|Sign in|Email delivery|Invitation delivery|Your account|No more website)/.test(
      error.message,
    )
  )
    return error.message;
  return "Could not complete this website request. Please reload and try again.";
}

export type PreviewExpiration = "never" | "7d" | "30d" | "60d" | "90d" | "custom";
export type PreviewSettingsInput = { expiration: PreviewExpiration; expiresAt?: string };
export type PreviewStatus = "not_created" | "active" | "expired" | "revoked";
export type PreviewLinkInfo = {
  status: PreviewStatus;
  expiration: PreviewExpiration;
  expiresAt: string | null;
  url: string | null;
  canReactivate: boolean;
  handedOver: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  lastAccessedAt: string | null;
};
export function previewExpiry(input: PreviewSettingsInput = { expiration: "never" }, now = Date.now()): string | null {
  if (!input || typeof input !== "object") throw Error("Check the preview expiration setting.");
  if (input.expiration === "never") return null;
  const days = ({ "7d": 7, "30d": 30, "60d": 60, "90d": 90 } as Record<string, number>)[input.expiration];
  if (days) return new Date(now + days * 86400000).toISOString();
  if (input.expiration !== "custom" || typeof input.expiresAt !== "string" ||
      !/^\d{4}-\d\d-\d\dT/.test(input.expiresAt)) throw Error("Check the preview expiration setting.");
  const expiry = Date.parse(input.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= now) throw Error("Choose a future preview expiration date.");
  return new Date(expiry).toISOString();
}
export function previewStatus(row: Record<string, unknown>, now = Date.now()): PreviewStatus {
  if (row.state === "CLAIMED" || row.preview_revoked_at || (!row.preview_hash && row.preview_created_at)) return "revoked";
  if (!row.preview_hash) return "not_created";
  const expires = row.preview_expires_at instanceof Date ? row.preview_expires_at.getTime() : new Date(String(row.preview_expires_at)).getTime();
  if (row.preview_expires_at && expires <= now) return "expired";
  return "active";
}
