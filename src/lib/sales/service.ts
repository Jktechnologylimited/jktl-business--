import "server-only";
import { getSql } from "@/lib/db/client";
import { requireAdminCapability } from "@/lib/admin-session";
import { can, normaliseRole } from "@/lib/admin-permissions";
import { activePreparer, assignedFounder, visibleLead } from "./authority";
import { accessibleLead } from "./outreach";
import { authRateLimit } from "@/lib/security/auth-rate-limit";
import { createDraft } from "@/lib/client-websites/store";
import { addressSuggestions } from "@/lib/websites/model";
import { templateBusinessType } from "@/lib/template-selection";
import { parseWebsiteDocument } from "@/lib/website-templates";
import { initializeDomainPayment, verifyTransaction, isPaystackConfigured } from "@/lib/paystack";
import { clean, email, uuid } from "./model";
import { currentCampaign, getLead, activeOwner, addEvent } from "./store";
import { recordVerifiedSale, recordSaleRisk, activateSaleForDraft } from "./payments";
import { SALES_ENGINE_ENABLED } from "./availability";

export const query = (text: string, params: unknown[] = []) => getSql().query(text, params);
export const origin = () => (process.env.NEXT_PUBLIC_APP_URL || "https://business.jktl.com.ng").replace(/\/$/, "");
export const paymentsConfigured = () => isPaystackConfigured();
export async function operator(action: string, cap = 60) {
  const prepare = ["import", "edit", "queue", "generate-demo", "process", "retry", "preview", "message", "save-message", "submit-review", "discovery", "place-reference"];
  const actor = await requireAdminCapability(prepare.includes(action) ? "prepare_sales_leads" : action === "review" ? "review_sales_leads" : "run_lead_engine");
  if (!SALES_ENGINE_ENABLED && !["reconcile", "close-unused-order"].includes(action))
    throw Error("Use Client websites. The separate Sales Engine is disabled.");
  await authRateLimit(actor.id, "sales-" + action, cap, 3600);
  return actor;
}
export async function dashboard(actor: string) {
  const profile = (await query(`SELECT role,permission_overrides FROM admin_users WHERE id=$1 AND disabled_at IS NULL AND staff_revoked_at IS NULL`, [actor]))[0];
  if (!profile || !can(normaliseRole(String(profile.role)), "view_sales_workspace", profile.permission_overrides as Record<string, boolean>)) throw Error("Sales access unavailable.");
  if (profile.role !== "owner") {
    const [totals, owners] = await Promise.all([
      query(`SELECT count(*)::int total,count(*) FILTER(WHERE s.outreach_status='awaiting_review')::int awaiting_review,count(*) FILTER(WHERE s.outreach_status='ready')::int ready FROM sales_leads s WHERE ${visibleLead("$1")}`, [actor]),
      profile.role === "executive_associate" ? query(`SELECT id,name FROM admin_users WHERE role='owner' AND disabled_at IS NULL AND staff_revoked_at IS NULL ORDER BY name,id`, []) : Promise.resolve([]),
    ]);
    return { campaign: { id: "", name: "Sales preparation", target_kobo: "0", starts_on: new Date().toISOString().slice(0,10), duration_days: 7 }, totals: totals[0], payments: {}, daily: [], jobs: [], owners, costs: [] };
  }
  const campaign = await currentCampaign(query, actor);
  const startKey = new Date(campaign.starts_on as string).toISOString().slice(0,10);
  const startTime = new Date(startKey + "T00:00:00+01:00");
  const endTime = new Date(startTime.getTime() + Number(campaign.duration_days) * 86400000);
  const [totals, payments, receipts, jobs, owners, costs, annual] = await Promise.all([
    query(`SELECT count(*)::int total,count(*) FILTER(WHERE score>=70)::int qualified,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM sales_demos d WHERE d.prospect_id=s.prospect_id))::int demos,count(*) FILTER(WHERE first_contact_at IS NOT NULL)::int contacted,count(*) FILTER(WHERE stage IN('interested','negotiating','payment_pending'))::int interested,count(*) FILTER(WHERE stage='converted')::int converted,count(*) FILTER(WHERE stage='payment_pending')::int pending,count(*) FILTER(WHERE next_followup_at<=now() AND consent='granted' AND stage NOT IN('not_interested','converted') AND p.suppressed=false)::int due FROM sales_leads s JOIN prospects p ON p.id=s.prospect_id`, []),
    query(`SELECT count(CASE WHEN paid_at IS NOT NULL THEN 1 END)::int paid_orders,
    COALESCE(sum(CASE WHEN paid_at IS NOT NULL THEN amount_kobo-refunded_kobo ELSE 0 END),0)::text collected,
    COALESCE(sum(CASE WHEN (paid_at AT TIME ZONE 'Africa/Lagos')::date=(now() AT TIME ZONE 'Africa/Lagos')::date THEN amount_kobo-refunded_kobo ELSE 0 END),0)::text today,
    COALESCE(sum(CASE WHEN paid_at>now()-interval '7 days' THEN amount_kobo-refunded_kobo ELSE 0 END),0)::text AS "week",
    COALESCE(sum(CASE WHEN paid_at>now()-interval '30 days' THEN amount_kobo-refunded_kobo ELSE 0 END),0)::text AS "month",
    COALESCE(sum(CASE WHEN status IN('issued','initializing','ready') THEN amount_kobo ELSE 0 END),0)::text outstanding_quotes,
    COALESCE(sum(CASE WHEN terms_accepted_at IS NOT NULL AND status IN('initializing','ready','paid') THEN amount_kobo ELSE 0 END),0)::text accepted_orders,
    COALESCE(sum(CASE WHEN paid_at>=$1::timestamptz AND paid_at<$2::timestamptz THEN amount_kobo-refunded_kobo ELSE 0 END),0)::text campaign_collected FROM sales_orders`, [startTime.toISOString(), endTime.toISOString()]),
    query(`SELECT to_char(paid_at AT TIME ZONE 'Africa/Lagos','YYYY-MM-DD') AS "day",sum(amount_kobo-refunded_kobo)::text amount FROM sales_orders WHERE paid_at>=$1::timestamptz AND paid_at<$2::timestamptz GROUP BY 1 ORDER BY 1`, [startTime.toISOString(), new Date(Math.min(endTime.getTime(),startTime.getTime()+31*86400000)).toISOString()]),
    query(`SELECT status,count(*)::int count FROM sales_jobs GROUP BY status`, []),
    query(`SELECT id,name FROM admin_users WHERE role='owner' AND disabled_at IS NULL AND staff_revoked_at IS NULL ORDER BY name,id`, []),
    query(`SELECT provider,count(*)::int calls,COALESCE(sum(input_tokens+cached_tokens+output_tokens),0)::text tokens,COALESCE(sum(estimated_cost_kobo),0)::text estimated_kobo,count(*) FILTER(WHERE estimated_cost_kobo IS NULL)::int unpriced_calls FROM sales_api_usage WHERE created_at>now()-interval '30 days' GROUP BY provider`, []),
    query(`SELECT COALESCE(sum(o.amount_kobo),0)::text acquired_annual_value FROM sales_orders o JOIN website_plan_subscriptions w ON w.organization_id=o.organization_id WHERE o.activation_state='active' AND o.status='paid' AND o.risk_hold=false AND w.period_end>now() AND w.status='active' AND w.last_paid_at=o.paid_at`, []),
  ]);
  const byDay = new Map(receipts.map(row => [String(row.day), String(row.amount)]));
  const daily = Array.from({ length: Math.min(31, Number(campaign.duration_days)) }, (_, index) => {
    const day = new Date(new Date(startKey + "T00:00:00Z").getTime() + index * 86400000).toISOString().slice(0,10);
    return { day, amount: byDay.get(day) || "0" };
  });
  return { campaign, totals: totals[0], payments: { ...payments[0], ...annual[0] }, daily, jobs, owners, costs };
}
export async function detail(id: string, actor: string) {
  const lead = await accessibleLead(query, actor, id);
  const history = await query(`SELECT id,kind,detail,created_at FROM sales_events WHERE prospect_id=$1 ORDER BY created_at DESC,id DESC LIMIT 30`, [lead.id]);
  const founder = (await query(`SELECT 1 FROM admin_users a WHERE a.id=$1 AND a.role='owner' AND a.disabled_at IS NULL AND a.staff_revoked_at IS NULL`, [actor])).length > 0;
  if (!founder) {
    Object.assign(lead, { owner_name: "", owner_email: "", ownership_evidence: "", ownership_verified_at: null, demo_approved_at: null, handover_draft_id: null, order_public_id: null, order_reference: null, order_plan_id: null, order_status: null, activation_state: null, amount_kobo: null, risk_note: null });
  }
  return { lead, history: founder ? history : history.filter(row => ["IMPORTED", "LEAD_UPDATED", "MESSAGE_PREPARED", "REVIEW_REQUESTED", "OUTREACH_APPROVED", "PREPARATION_REQUESTED", "DEMO_GENERATED", "CONTACT_RECORDED", "CONVERSATION_UPDATED"].includes(String(row.kind))) };
}
export async function approveOwner(actor: string, id: string, version: number, input: { name: string; email: string; evidence: string; approved: boolean }) {
  const lead = await getLead(query, id);
  if (!(await query(`SELECT s.prospect_id FROM sales_leads s WHERE s.prospect_id=$1 AND ${assignedFounder("$2")} AND s.outreach_status IN('contacted','interested','payment_pending')`, [id, actor]))[0]) throw Error("Review and assign this lead in the outreach queue, then record outreach before handover.");
  if (!lead || lead.suppressed || lead.consent !== "granted" || !lead.contact_verified) throw Error("Confirm contact permission and verified business details first.");
  if (input.approved !== true) throw Error("Review and approve the demonstration's services, photographs and factual details before handover.");
  const name = clean(input.name, "the authorized owner's name", 120, true), ownerEmail = email(input.email, true), evidence = clean(input.evidence, "ownership confirmation", 1000, true, true);
  if (evidence.length < 10) throw Error("Record how the business authorized this owner and approved the content.");
  if (lead.handover_draft_id) {
    if (lead.owner_email !== ownerEmail || lead.owner_name !== name) throw Error("The handover owner is already set. Revoke or correct that invitation in Client websites.");
    return lead.handover_draft_id;
  }
  const demo = (await query(`SELECT document FROM sales_demos WHERE prospect_id=$1`, [lead.id]))[0];
  if (!demo) throw Error("Generate and review a demonstration first.");
  const doc = parseWebsiteDocument(demo.document);
  doc.demoContent = false;
  if (doc.beauty) doc.beauty.demoContent = false;
  const rows = await query(`UPDATE sales_leads SET owner_name=$4,owner_email=$5,ownership_evidence=$6,ownership_verified_at=now(),demo_approved_at=now(),version=version+1,updated_at=now() WHERE prospect_id=$1 AND version=$3 AND handover_draft_id IS NULL AND EXISTS(SELECT 1 FROM sales_leads s WHERE s.prospect_id=$1 AND ${assignedFounder("$2")} AND s.outreach_status IN('contacted','interested','payment_pending')) RETURNING prospect_id`, [lead.id, actor, version, name, ownerEmail, evidence]);
  if (!rows[0]) throw Error("This lead changed. Reload before approving it.");
  // A deterministic draft ID makes crash recovery/repeated approval idempotent.
  const draftId = await createDraft(query, actor, { businessName: lead.business_name, ownerName: name, email: ownerEmail, phone: lead.phone, businessType: templateBusinessType(lead.template_id), subdomain: addressSuggestions(lead.business_name)[0] || "client-" + lead.id.slice(0, 8), templateId: lead.template_id, businessEmail: lead.email, address: lead.address, city: lead.city, state: lead.state }, { id: lead.id, document: doc });
  await query(`UPDATE sales_leads SET handover_draft_id=$2 WHERE prospect_id=$1 AND owner_email=$3 AND handover_draft_id IS NULL`, [lead.id, draftId, ownerEmail]);
  await addEvent(query, actor, lead.id, "OWNER_CONFIRMED", { name, email: ownerEmail, evidence, draftId });
  return draftId;
}
export async function publicDemo(token: string) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(token)) return null;
  const row = (await query(`SELECT p.business_name,d.template_id,d.document FROM sales_demos d JOIN sales_leads s ON s.prospect_id=d.prospect_id JOIN prospects p ON p.id=d.prospect_id WHERE d.public_id=$1 AND d.expires_at>now() AND p.suppressed=false AND s.stage NOT IN('not_interested','converted') AND (${activePreparer("s.prepared_by")} OR ${activeOwner("s.assigned_to")})`, [uuid(token)]))[0];
  return row ? { name: String(row.business_name), templateId: String(row.template_id), document: parseWebsiteDocument(row.document) } : null;
}
export async function publicOrder(token: string) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(token)) return null;
  return (await query(`SELECT ${activeOwner("o.created_by")} owner_active,o.id,o.public_id,o.reference,o.plan_id,o.amount_kobo,o.status,o.paid_at,o.activation_state,o.risk_note,o.expires_at,p.business_name,p.suppressed,s.consent,o.authorization_url FROM sales_orders o JOIN sales_leads s ON s.prospect_id=o.prospect_id JOIN prospects p ON p.id=o.prospect_id WHERE o.public_id=$1`, [uuid(token)]))[0] || null;
}
export async function checkout(token: string, acceptTerms: boolean) {
  await authRateLimit(uuid(token), "sales-checkout", 8, 900);
  if (acceptTerms !== true) throw Error("Review and accept the one-year prepaid plan terms.");
  const order = await publicOrder(token);
  if (!order || !order.owner_active || order.suppressed || order.consent !== "granted" || new Date(String(order.expires_at)) <= new Date()) throw Error("This payment link is closed. Contact JKTL for help.");
  if (!paymentsConfigured()) throw Error("Payment setup is incomplete. Contact JKTL; no new checkout or charge was created.");
  if (order.status === "ready" && order.authorization_url) return String(order.authorization_url);
  if (order.status !== "issued") throw Error("This payment is being confirmed or has already been received. Use Check payment or ask JKTL to reconcile it.");
  const rows = await query(`UPDATE sales_orders SET status='initializing',terms_accepted_at=now(),updated_at=now() WHERE id=$1 AND status='issued' RETURNING id,reference,plan_id,amount_kobo,payer_email`, [order.id]);
  if (!rows[0]) throw Error("Payment preparation is already in progress. No duplicate checkout was created.");
  const reserved = rows[0];
  const result = await initializeDomainPayment({ email: String(reserved.payer_email), amountKobo: Number(reserved.amount_kobo), reference: String(reserved.reference), callbackUrl: `${origin()}/sales-checkout/${token}`, metadata: { type: "sales_plan", orderId: reserved.id, planId: reserved.plan_id } });
  if (result.reference !== reserved.reference || !/^https:\/\/checkout\.paystack\.com\//.test(result.authorizationUrl)) throw Error("Unexpected payment provider response. JKTL must reconcile the original reference.");
  await query(`UPDATE sales_orders SET authorization_url=$2,status='ready',updated_at=now() WHERE id=$1 AND status='initializing'`, [reserved.id, result.authorizationUrl]);
  return result.authorizationUrl;
}
export async function confirmOrder(token: string) {
  await authRateLimit(uuid(token), "sales-confirm-payment", 12, 900);
  const order = await publicOrder(token);
  if (!order) throw Error("This payment link is unavailable.");
  if (!order.paid_at) await recordVerifiedSale(query, await verifyTransaction(String(order.reference)) as unknown as Record<string, unknown>);
  return publicOrder(token);
}
export async function handleSalesEvent(event: string, data: Record<string, unknown>) {
  const transaction = data.transaction && typeof data.transaction === "object" ? data.transaction as Record<string, unknown> : {};
  const reference = String(data.reference || transaction.reference || "");
  if (!reference.startsWith("jktl_sales_")) return false;
  if (event === "charge.success") { await recordVerifiedSale(query, data); return true; }
  return recordSaleRisk(query, event, data);
}
export async function activateSalesHandover(draftId: string) {
  // Older handovers remain usable before the additive Sales migration is applied.
  if (!(await query("SELECT to_regclass('public.sales_orders') name", []))[0]?.name) return;
  const result = await activateSaleForDraft(query, draftId);
  if (result.activated) {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/sites/" + result.subdomain);
    revalidatePath("/business/website");
  }
  return result;
}
export async function saveCampaign(actor: string, data: { name: string; targetNaira: number; startsOn: string; durationDays: number }) {
  const campaign = await currentCampaign(query, actor);
  const name = clean(data.name, "the campaign name", 120, true), startsOn = clean(data.startsOn, "the start date", 10, true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || !Number.isSafeInteger(data.targetNaira) || data.targetNaira < 1 || data.targetNaira > 1000000000000 || !Number.isInteger(data.durationDays) || data.durationDays < 1 || data.durationDays > 365) throw Error("Check the campaign date, target and duration.");
  await query(`UPDATE sales_campaigns SET name=$3,target_kobo=$4,starts_on=$5,duration_days=$6 WHERE id=$1 AND ${activeOwner("$2")}`, [campaign.id, actor, name, data.targetNaira * 100, startsOn, data.durationDays]);
}
export async function logUsage(input: { actor?: string; lead?: string; provider: string; operation: string; outcome: string; model?: string; inputTokens?: number; cached?: number; output?: number; estimate?: number }) {
  await query(`INSERT INTO sales_api_usage(actor_id,prospect_id,provider,operation,outcome,model,input_tokens,cached_tokens,output_tokens,estimated_cost_kobo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [input.actor || null, input.lead || null, input.provider, input.operation, input.outcome, input.model || "", input.inputTokens || 0, input.cached || 0, input.output || 0, input.estimate ?? null]);
}
