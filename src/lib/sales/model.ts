import type { OutreachFields } from "./outreach-model";
import { getWebsiteTemplate, websiteTemplates, templateDraft, parseWebsiteDocument, type WebsiteDocument } from "@/lib/website-templates";
import { websitePlanQuote, type PlanId } from "@/lib/website-pricing";

export const STAGES = [
  ["new", "New lead"], ["qualified", "Qualified"], ["demo_generated", "Demo generated"],
  ["permission_requested", "Permission requested"], ["demo_sent", "Demo sent"], ["interested", "Interested"],
  ["negotiating", "Negotiating"], ["payment_pending", "Payment pending"], ["converted", "Converted"], ["not_interested", "Not interested"],
] as const;
export type Stage = typeof STAGES[number][0];
export const MESSAGE_KINDS = ["permission", "introduction", "demonstration", "benefits", "pricing", "first_followup", "second_followup", "final_followup", "payment", "onboarding"] as const;
export type MessageKind = typeof MESSAGE_KINDS[number];
export type Consent = "unknown" | "permission_only" | "granted" | "opted_out";
export type Requirements = { appointments?: boolean; payments?: boolean; chatbot?: boolean; seats?: number; active?: boolean; outdatedEvidence?: string };
export type LeadInput = {
  businessName: string; category: string; country: string; city: string; state?: string;
  address?: string; phone?: string; email?: string; website?: string; templateId?: string;
};
export type LeadRow = Partial<OutreachFields> & {
  country_rule?: string; handover_job_status?: string; handover_job_error?: string;
  live_subdomain?: string | null; live_published?: boolean;
  id: string; business_name: string; category: string; country: string; city: string; state: string;
  address: string; phone: string; email: string; website: string; source_note: string;
  stage: Stage; consent: Consent; consent_evidence: string; contact_verified: boolean; suppressed: boolean;
  score: number; score_reasons: string[]; recommended_plan: Exclude<PlanId, "free">;
  requirements: Requirements; template_id: string; notes: string; version: number;
  next_followup_at: string | null; first_contact_at: string | null; followup_step: number;
  owner_name: string; owner_email: string; ownership_evidence: string; ownership_verified_at: string | null;
  demo_approved_at: string | null; handover_draft_id: string | null; created_by: string;
  assigned_to: string | null; demo_public_id: string | null; demo_expires_at: string | null;
  generation_mode: string | null; order_public_id: string | null; order_reference: string | null;
  order_plan_id: string | null; order_status: string | null; activation_state: string | null; amount_kobo: number | null;
  risk_note: string | null; job_status: string | null; job_error: string | null;
};
/** Keep the edit form and server invalidation in agreement about which public
 * details belong to a generated demonstration. */
export function demoIdentityChanged(lead: LeadRow, input: LeadInput, contactVerified: boolean) {
  const identity = { ...input, templateId: input.templateId || recommendedTemplate(input.category), country: input.country.trim().toUpperCase() };
  const fields = [
    ["businessName", "business_name"], ["category", "category"], ["country", "country"],
    ["city", "city"], ["state", "state"], ["address", "address"], ["phone", "phone"],
    ["email", "email"], ["website", "website"], ["templateId", "template_id"],
  ] as const;
  return fields.some(([inputKey, savedKey]) => String(identity[inputKey] || "").trim() !== String(lead[savedKey] || "").trim()) || (contactVerified === true) !== lead.contact_verified;
}
export type DashboardData = {
  campaign: { id: string; name: string; target_kobo: string; starts_on: string; duration_days: number };
  totals: Record<string, number>; payments: Record<string, string>;
  daily: { day: string; amount: string }[]; jobs: { status: string; count: number }[];
  owners: { id: string; name: string }[];
  costs: { provider: string; calls: number; tokens: string; estimated_kobo: string; unpriced_calls: number }[];
};
export type HistoryItem = { id: string; kind: string; detail: Record<string, unknown>; created_at: string };
export type LeadSummary = Partial<LeadRow> & Pick<LeadRow, "id" | "business_name" | "category" | "country" | "city" | "stage" | "score" | "next_followup_at">;
export const uuid = (value: unknown): string => {
  if (typeof value !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) throw Error("Choose a valid record.");
  return value;
};
export function clean(value: unknown, label: string, max: number, required = false, multiline = false) {
  const invalid = multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/ : /[\u0000-\u001f<>]/;
  if (typeof value !== "string" || value.length > max || invalid.test(value) || (required && !value.trim())) throw Error(`Check ${label}.`);
  return value.trim().replace(/\r\n?/g, "\n");
}
export function email(value: unknown, required = false) {
  const result = clean(value ?? "", "the email address", 254, required).toLowerCase();
  if (result && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw Error("Check the email address.");
  return result;
}
export function safeWebsite(value: unknown) {
  const source = clean(value ?? "", "the website URL", 2000);
  if (!source) return "";
  const url = new URL(/^https?:\/\//.test(source) ? source : "https://" + source);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || !url.hostname.includes(".")) throw Error("Check the website URL.");
  return url.href;
}
export function recommendedTemplate(category: string) {
  const name = category.toLowerCase();
  const choices: [RegExp, string][] = [
    [/med.?spa|aesthetic|skin|cosmetic/, "aurelia-med-spa"], [/senior|home.?care|elder/, "clinic"],
    [/wealth|retirement|financial|insurance/, "consultancy"], [/dental|dentist|health|clinic/, "clinic"],
    [/salon|hair|barber|beauty/, "hair-salon"], [/real estate|property/, "real-estate"],
    [/hotel|hospitality/, "hotel"], [/car|automobile|dealership/, "auto-service"],
    [/school|education/, "school"], [/law|legal|attorney/, "law-firm-counsel"],
  ];
  return choices.find(([pattern]) => pattern.test(name))?.[1] || "consultancy";
}
export function validateLead(raw: LeadInput): LeadInput {
  if (!raw || typeof raw !== "object") throw Error("Check the lead details.");
  const country = clean(raw.country, "the two-letter country code", 2, true).toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw Error("Use a two-letter country code.");
  const category = clean(raw.category, "the industry", 120, true), templateId = raw.templateId || recommendedTemplate(category);
  if (!getWebsiteTemplate(templateId) || getWebsiteTemplate(templateId)?.kind === "blank") throw Error("Choose a complete existing template.");
  const phone = clean(raw.phone ?? "", "the public phone", 40);
  if (phone && !/^[+()\d .-]+$/.test(phone)) throw Error("Check the public phone.");
  return { businessName: clean(raw.businessName, "the business name", 120, true), category, country,
    city: clean(raw.city, "the city", 100, true), state: clean(raw.state ?? "", "the state", 100),
    address: clean(raw.address ?? "", "the address", 300), phone, email: email(raw.email), website: safeWebsite(raw.website), templateId };
}
export function qualify(lead: LeadInput, requirements: Requirements = {}) {
  const reasons: string[] = []; let score = 0;
  if (!lead.website) { score += 30; reasons.push("No website supplied; confirm this with the business."); }
  else if (/instagram\.com|facebook\.com|linktr\.ee/.test(lead.website)) { score += 25; reasons.push("A social page is supplied as the website."); }
  else { score += 5; reasons.push("Existing website supplied; no quality claim has been inferred."); }
  if (requirements.outdatedEvidence) { score += 15; reasons.push("Operator-recorded website issue: " + clean(requirements.outdatedEvidence, "website evidence", 300)); }
  if (getWebsiteTemplate(lead.templateId || recommendedTemplate(lead.category))) { score += 20; reasons.push("An existing template can demonstrate the relevant business category."); }
  if (requirements.appointments) { score += 10; reasons.push("Appointment requirements confirmed."); }
  if (requirements.payments) { score += 10; reasons.push("Payment collection requirements confirmed."); }
  if (requirements.active) { score += 10; reasons.push("Business activity confirmed by the operator."); }
  if (lead.phone || lead.email) score += 5;
  if (lead.city && lead.address) score += 5;
  const seats = Math.max(1, Number(requirements.seats) || 1);
  if (!Number.isInteger(seats) || seats > 25) throw Error("Confirm between 1 and 25 team seats; larger requirements need a custom quote.");
  const plan = seats > 10 ? "elite" : requirements.chatbot || seats > 5 ? "business" : requirements.appointments || requirements.payments || seats > 2 ? "growth" : "starter";
  return { score: Math.min(100, score), reasons, priority: score >= 70 ? "High" : score >= 40 ? "Medium" : "Low", plan };
}
export function permission(lead: Pick<LeadRow, "consent" | "contact_verified" | "suppressed" | "phone" | "country_rule" | "stage">, kind: MessageKind) {
  const marketPermits = lead.country_rule === "permitted" || (lead.country_rule === "consent_required" && lead.consent === "granted");
  return (lead.stage !== "converted" || kind === "onboarding") && lead.stage !== "not_interested" && marketPermits && !lead.suppressed && lead.contact_verified && (lead.consent === "granted" || (lead.consent === "permission_only" && kind === "permission"));
}
export function whatsappUrl(phone: string, message: string) {
  const digits = phone.replace(/[^\d]/g, "");
  return /^\d{8,15}$/.test(digits) && !digits.startsWith("0") ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null;
}
export function salesMessage(lead: LeadRow, kind: MessageKind, origin: string) {
  if (!(MESSAGE_KINDS as readonly string[]).includes(kind)) throw Error("Choose a supported message.");
  const preview = lead.demo_public_id && lead.demo_expires_at && new Date(lead.demo_expires_at) > new Date() ? `${origin}/sales-preview/${lead.demo_public_id}` : "";
  const payment = lead.order_public_id ? `${origin}/sales-checkout/${lead.order_public_id}` : "";
  const selectedPlan = lead.order_plan_id || lead.recommended_plan;
  const quote = websitePlanQuote(selectedPlan, "yearly");
  const money = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format((lead.amount_kobo || quote.amountKobo) / 100);
  if (kind === "demonstration" && !preview) throw Error("Create a current demonstration link first.");
  if (kind === "payment" && (!payment || !["issued", "initializing", "ready"].includes(lead.order_status || ""))) throw Error("Create an available payment link first.");
  const hello = `Hello ${lead.business_name}, this is John from JK Technology Limited.`;
  const stop = "If you prefer no further messages, please let me know and I will stop.";
  const bodies: Record<MessageKind, string> = {
    permission: `${hello} May I share an independent website demonstration prepared for your business? There is no obligation. ${stop}`,
    introduction: `${hello} We help businesses get a free website, create professional invoices and accept online payments. Would a short conversation about ${lead.business_name} be useful? ${stop}`,
    demonstration: `${hello} Here is an independent JKTL demonstration, not your official website: ${preview || "[Create a current demonstration link first]"}. It shows a possible approach; services, photographs and details need your approval. Would you like to discuss it? ${stop}`,
    benefits: `${hello} A clear website can help visitors understand your services and reach you. JKTL Business also offers invoicing and online payments. We can discuss the features you actually need before choosing a plan. ${stop}`,
    pricing: `${hello} Based on the requirements discussed, ${selectedPlan === "elite" ? "Business Elite" : selectedPlan[0].toUpperCase() + selectedPlan.slice(1)} is ${money} for one year. Domain registration, business email and custom work are separate where applicable. The free website option remains available. ${stop}`,
    first_followup: `${hello} Following up on our conversation: would you like to review the website demonstration${preview ? " at " + preview : ""} together? ${stop}`,
    second_followup: `${hello} Is there a question about the website or subscription that would help you decide? I can explain the next step or leave this with you. ${stop}`,
    final_followup: `${hello} I will close this follow-up for now. You can contact us whenever you would like to revisit a website, invoices or online payments. ${stop}`,
    payment: `${hello} If you are ready to proceed, review the agreed plan and pay securely here: ${payment || "[Create a payment link after confirming the owner]"}. Activation follows verified payment and secure owner handover. This checkout does not authorize automatic renewals. ${stop}`,
    onboarding: `${hello} Once payment is verified, your approved owner receives a secure invitation to set or use their own password and manage the website in JKTL Business. No password is sent by email. Please follow that invitation to complete handover.`,
  };
  return { text: bodies[kind], canContact: permission(lead, kind), whatsapp: permission(lead, kind) ? whatsappUrl(lead.phone, bodies[kind]) : null };
}
export function buildDemo(lead: LeadRow): WebsiteDocument {
  const doc = templateDraft(lead.template_id, lead.business_name, lead.contact_verified ? { email: lead.email, phone: lead.phone, address: lead.address, city: lead.city, state: lead.state } : {});
  // Unapproved representations remain explicitly illustrative, including stock pictures.
  doc.demoContent = true;
  if (doc.beauty) doc.beauty.demoContent = true;
  return parseWebsiteDocument(doc);
}
export const templateOptions = () => websiteTemplates.filter(t => t.kind !== "blank").map(t => ({ id: t.id, name: t.name, category: t.category }));
