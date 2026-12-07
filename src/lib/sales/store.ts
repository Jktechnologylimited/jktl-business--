import { createHash, randomUUID } from "node:crypto";
import type { Query } from "@/lib/website-plan-store";
import { websitePlanQuote } from "@/lib/website-pricing";
import { clean, email, uuid, validateLead, qualify, type LeadInput, type LeadRow, type LeadSummary, type Consent, type Stage, type Requirements } from "./model";

export const activeOwner = (id: string) => `EXISTS(SELECT 1 FROM admin_users a WHERE a.id=${id} AND a.role='owner' AND a.disabled_at IS NULL AND a.staff_revoked_at IS NULL)`;
export async function reserveAiCall(q: Query) {
  const rows = await q(`INSERT INTO sales_ai_budget(day,calls) VALUES((now() AT TIME ZONE 'Africa/Lagos')::date,1) ON CONFLICT(day) DO UPDATE SET calls=sales_ai_budget.calls+1 WHERE sales_ai_budget.calls<50 RETURNING calls`, []);
  return rows.length > 0;
}
const columns = `w.subdomain live_subdomain,w.published live_published,COALESCE(r.rule,'review_required') country_rule,ij.status handover_job_status,ij.error handover_job_error,p.id,p.business_name,p.category,p.country,p.city,p.state,p.address,p.phone,p.email,p.website,p.suppressed,s.source_note,s.stage,s.consent,s.consent_evidence,s.contact_verified,s.score,s.score_reasons,s.recommended_plan,s.requirements,s.template_id,s.notes,s.version,s.next_followup_at,s.first_contact_at,s.followup_step,s.owner_name,s.owner_email,s.ownership_evidence,s.ownership_verified_at,s.demo_approved_at,s.handover_draft_id,s.created_by,s.assigned_to,d.public_id demo_public_id,d.expires_at demo_expires_at,d.generation_mode,o.public_id order_public_id,o.reference order_reference,o.plan_id order_plan_id,o.status order_status,o.activation_state,o.amount_kobo,o.risk_note,j.status job_status,j.error job_error`;
const joins = `FROM sales_leads s JOIN prospects p ON p.id=s.prospect_id LEFT JOIN client_website_drafts h ON h.id=s.handover_draft_id LEFT JOIN business_websites w ON w.id=h.site_id AND w.organization_id=h.organization_id LEFT JOIN outreach_country_rules r ON r.country_code=upper(p.country) LEFT JOIN sales_jobs ij ON ij.prospect_id=s.prospect_id AND ij.kind='invite' LEFT JOIN sales_demos d ON d.prospect_id=s.prospect_id LEFT JOIN LATERAL(SELECT * FROM sales_orders WHERE prospect_id=s.prospect_id ORDER BY created_at DESC,id DESC LIMIT 1)o ON true LEFT JOIN sales_jobs j ON j.prospect_id=s.prospect_id AND j.kind='demo'`;
export async function getLead(q: Query, id: string) {
  return (await q(`SELECT ${columns} ${joins} WHERE p.id=$1`, [uuid(id)]))[0] as unknown as LeadRow | undefined;
}
export async function currentCampaign(q: Query, actor: string) {
  const existing = (await q(`SELECT id,name,target_kobo,starts_on,duration_days FROM sales_campaigns WHERE current`, []))[0];
  if (existing) return existing;
  await q(`INSERT INTO sales_campaigns(created_by) SELECT $1 WHERE ${activeOwner("$1")} ON CONFLICT DO NOTHING`, [actor]);
  const row = (await q(`SELECT id,name,target_kobo,starts_on,duration_days FROM sales_campaigns WHERE current`, []))[0];
  if (!row) throw Error("Sales campaign is unavailable.");
  return row;
}
const normal = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export async function importLeads(q: Query, actor: string, sources: LeadInput[], sourceNote: string) {
  if (!Array.isArray(sources) || !sources.length || sources.length > 100) throw Error("Import between 1 and 100 authorized leads at a time.");
  const note = clean(sourceNote, "the authorized source and usage permission", 500, true);
  if (note.length < 3) throw Error("Describe the authorized source.");
  const campaign = await currentCampaign(q, actor);
  const records = sources.map(raw => {
    const lead = validateLead(raw), score = qualify(lead);
    const key = createHash("sha256").update([lead.country, normal(lead.businessName), normal(lead.city)].join(":" )).digest("hex");
    return { id: randomUUID(), key, business_name: lead.businessName, category: lead.category, country: lead.country, city: lead.city, state: lead.state, address: lead.address, phone: lead.phone, email: lead.email, website: lead.website, template_id: lead.templateId, score: score.score, reasons: score.reasons, plan: score.plan };
  });
  const rows = await q(`WITH input AS MATERIALIZED(SELECT DISTINCT ON(key) * FROM jsonb_to_recordset($2::jsonb) AS x(id uuid,key text,business_name text,category text,country text,city text,state text,address text,phone text,email text,website text,template_id text,score integer,reasons jsonb,plan text)),
  added AS(INSERT INTO prospects(id,source,source_ref,business_name,niche,category,country,city,state,address,phone,email,website,unsubscribe_token,raw)
  SELECT x.id,'csv','sales_'||x.key,x.business_name,'',x.category,x.country,x.city,x.state,x.address,x.phone,x.email,x.website,replace(gen_random_uuid()::text,'-',''),'{"jktl_sales_engine":true}'::jsonb FROM input x
  WHERE ${activeOwner("$1")} AND NOT EXISTS(SELECT 1 FROM prospects p WHERE (lower(p.business_name)=lower(x.business_name) AND lower(p.city)=lower(x.city) AND p.country=x.country) OR (x.email<>'' AND lower(p.email)=x.email) OR (length(regexp_replace(x.phone,'[^0-9]','','g'))>=8 AND p.country=x.country AND right(regexp_replace(p.phone,'[^0-9]','','g'),9)=right(regexp_replace(x.phone,'[^0-9]','','g'),9)))
  AND NOT EXISTS(SELECT 1 FROM users u JOIN organization_members m ON m.user_id=u.id AND m.active=true WHERE x.email<>'' AND lower(u.email)=x.email)
  AND NOT EXISTS(SELECT 1 FROM business_profiles b JOIN organizations z ON z.id=b.organization_id WHERE z.is_prospect=false AND ((lower(b.display_name)=lower(x.business_name)) OR (x.email<>'' AND lower(b.email)=x.email) OR (length(regexp_replace(x.phone,'[^0-9]','','g'))>=8 AND x.country='NG' AND right(regexp_replace(b.phone,'[^0-9]','','g'),9)=right(regexp_replace(x.phone,'[^0-9]','','g'),9))))
  ON CONFLICT DO NOTHING RETURNING id),
  leads AS(INSERT INTO sales_leads(prospect_id,dedupe_key,campaign_id,created_by,assigned_to,source_note,score,score_reasons,recommended_plan,template_id)
  SELECT a.id,x.key,$3,$1,$1,$4,x.score,x.reasons,x.plan,x.template_id FROM added a JOIN input x ON x.id=a.id RETURNING prospect_id),
  logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind) SELECT prospect_id,$1,'IMPORTED' FROM leads) SELECT prospect_id FROM leads`, [actor, JSON.stringify(records), campaign.id, note]);
  return { imported: rows.length, skipped: sources.length - rows.length, ids: rows.map(row => String(row.prospect_id)) };
}
export async function listLeads(q: Query, filters: { search?: string; stage?: string; country?: string; city?: string; category?: string; page?: number; due?: boolean }) {
  const page = Math.max(0, Math.min(10000, Math.floor(Number(filters.page) || 0)));
  const args = [filters.search?.trim().slice(0, 120) || "", filters.stage || "", filters.country || "", filters.city?.trim().slice(0, 100) || "", filters.category?.trim().slice(0, 100) || "", filters.due === true, page * 25];
  const rows = await q(`SELECT p.id,p.business_name,p.category,p.country,p.city,s.stage,s.score,s.next_followup_at FROM sales_leads s JOIN prospects p ON p.id=s.prospect_id WHERE ($1='' OR p.business_name ILIKE '%'||$1||'%' OR p.email ILIKE '%'||$1||'%') AND ($2='' OR s.stage=$2) AND ($3='' OR p.country=$3) AND ($4='' OR p.city ILIKE '%'||$4||'%') AND ($5='' OR p.category ILIKE '%'||$5||'%') AND ($6::boolean=false OR s.next_followup_at<=now() AND s.consent='granted' AND p.suppressed=false AND s.stage NOT IN('converted','not_interested')) ORDER BY s.score DESC,s.updated_at DESC,p.id LIMIT 26 OFFSET $7`, args);
  return { rows: rows.slice(0, 25) as unknown as LeadSummary[], hasMore: rows.length > 25, page };
}
export async function updateLead(q: Query, actor: string, id: string, version: number, data: {
  identity: LeadInput; requirements: Requirements; consent: Consent; evidence: string;
  contactVerified: boolean; notes: string; stage: Stage; assignedTo: string;
}) {
  const previous = await getLead(q, id);
  if (!previous) throw Error("This sales lead is unavailable.");
  const lead = validateLead(data.identity), requirements = {
    appointments: data.requirements?.appointments === true, payments: data.requirements?.payments === true,
    chatbot: data.requirements?.chatbot === true, active: data.requirements?.active === true,
    seats: Number(data.requirements?.seats) || 1, outdatedEvidence: clean(data.requirements?.outdatedEvidence || "", "website evidence", 300),
  };
  const score = qualify(lead, requirements);
  if (!["unknown", "permission_only", "granted", "opted_out"].includes(data.consent)) throw Error("Choose a valid contact permission.");
  const evidence = clean(data.evidence, "consent evidence", 1000, false, true), notes = clean(data.notes, "the sales notes", 5000, false, true);
  if (["granted", "permission_only"].includes(data.consent) && evidence.length < 10) throw Error("Record how contact is permitted, including the source or confirmation date.");
  if (previous.suppressed && data.consent !== "opted_out" && !(data.consent === "granted" && evidence !== previous.consent_evidence && evidence.length >= 10)) throw Error("Record fresh, explicit consent before reopening an opted-out lead.");
  const rule = (await q(`SELECT rule FROM outreach_country_rules WHERE country_code=$1`, [lead.country]))[0]?.rule;
  if (data.consent === "permission_only" && rule !== "permitted") throw Error("This market requires confirmed consent before a permission request through this tool.");
  if (["granted", "permission_only"].includes(data.consent) && rule === "blocked") throw Error("Contact through this tool is blocked for this market.");
  const { STAGES } = await import("./model");
  if (!STAGES.some(([stage]) => stage === data.stage)) throw Error("Choose a valid stage.");
  if (data.stage === "converted" && previous.stage !== "converted") throw Error("Conversion is recorded only after verified payment and owner handover.");
  if (previous.stage === "converted" && data.stage !== "converted") throw Error("A converted customer cannot be moved back into prospect outreach.");
  if (data.stage === "payment_pending" && !previous.order_reference) throw Error("Create a payment link before moving to payment pending.");
  if (["demo_generated", "demo_sent"].includes(data.stage) && !previous.demo_public_id) throw Error("Generate a demonstration first.");
  if (data.stage === "demo_sent" && data.consent !== "granted") throw Error("Demo sharing requires permission.");
  if (previous.handover_draft_id && [lead.businessName !== previous.business_name, lead.email !== previous.email, lead.phone !== previous.phone, lead.address !== previous.address, lead.city !== previous.city, lead.state !== previous.state, lead.templateId !== previous.template_id].some(Boolean)) throw Error("Edit this prepared handover in Client websites; its approved identity is locked here.");
  const stopped = data.consent === "opted_out" || data.stage === "not_interested";
  const identityChanged = [lead.businessName !== previous.business_name, lead.email !== previous.email, lead.phone !== previous.phone, lead.address !== previous.address, lead.city !== previous.city, lead.state !== previous.state, lead.templateId !== previous.template_id, data.contactVerified !== previous.contact_verified].some(Boolean);
  const rows = await q(`WITH changed AS(UPDATE sales_leads SET template_id=$4,requirements=$5::jsonb,score=$6,score_reasons=$7::jsonb,recommended_plan=$8,consent=$9,consent_evidence=$10,contact_verified=$11,notes=$12,stage=CASE WHEN $9='opted_out' THEN 'not_interested' ELSE $13 END,assigned_to=$14,version=version+1,updated_at=now(),next_followup_at=CASE WHEN $15::boolean OR $9<>'granted' THEN NULL ELSE next_followup_at END WHERE prospect_id=$1 AND version=$3 AND ${activeOwner("$2")} AND EXISTS(SELECT 1 FROM admin_users WHERE id=$14 AND role='owner' AND disabled_at IS NULL AND staff_revoked_at IS NULL) RETURNING prospect_id),
  updated AS(UPDATE prospects SET business_name=$16,email=$17,phone=$18,address=$19,city=$20,state=$21,country=$22,category=$23,website=$24,suppressed=$15,updated_at=now(),next_outreach_at=NULL WHERE id IN(SELECT prospect_id FROM changed)),
  invalidated AS(DELETE FROM sales_demos WHERE prospect_id IN(SELECT prospect_id FROM changed) AND $25::boolean AND $26::boolean=false),
  jobs AS(DELETE FROM sales_jobs WHERE prospect_id IN(SELECT prospect_id FROM changed) AND kind='demo' AND status<>'running' AND $25::boolean AND $26::boolean=false),
  logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,'LEAD_UPDATED',jsonb_build_object('stage',$13::text,'consent',$9::text,'evidence',$10::text) FROM changed) SELECT prospect_id FROM changed`, [uuid(id), actor, version, lead.templateId, JSON.stringify(requirements), score.score, JSON.stringify(score.reasons), score.plan, data.consent, evidence, data.contactVerified === true, notes, data.stage, uuid(data.assignedTo), stopped, lead.businessName, lead.email, lead.phone, lead.address, lead.city, lead.state, lead.country, lead.category, lead.website, identityChanged, Boolean(previous.handover_draft_id)]);
  if (!rows[0]) throw Error("This lead changed or its assigned owner is unavailable. Reload before saving.");
}
export async function queueDemos(q: Query, actor: string, ids: string[], useAi: boolean) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) throw Error("Select between 1 and 100 leads.");
  const rows = await q(`INSERT INTO sales_jobs(prospect_id,kind,use_ai) SELECT s.prospect_id,'demo',$3 FROM sales_leads s JOIN prospects p ON p.id=s.prospect_id WHERE s.prospect_id=ANY($2::uuid[]) AND s.handover_draft_id IS NULL AND s.stage NOT IN('converted','not_interested') AND p.suppressed=false AND ${activeOwner("$1")} AND NOT EXISTS(SELECT 1 FROM sales_demos WHERE prospect_id=s.prospect_id) ON CONFLICT DO NOTHING RETURNING id`, [actor, [...new Set(ids.map(uuid))], useAi === true]);
  return rows.length;
}
/** Individual sales generation resumes the saved job or upgrades a template
 * fallback. A running job and an approved handover cannot be overwritten. */
export async function queueSingleDemo(q: Query, actor: string, id: string, useAi: boolean) {
  const rows = await q(`INSERT INTO sales_jobs(prospect_id,kind,use_ai)
    SELECT s.prospect_id,'demo',$3 FROM sales_leads s JOIN prospects p ON p.id=s.prospect_id
    LEFT JOIN sales_demos d ON d.prospect_id=s.prospect_id
    WHERE s.prospect_id=$1 AND s.handover_draft_id IS NULL AND s.stage NOT IN('converted','not_interested')
    AND p.suppressed=false AND ${activeOwner("$2")} AND (d.prospect_id IS NULL OR ($3::boolean AND d.generation_mode<>'ai_assisted'))
    ON CONFLICT(prospect_id,kind) DO UPDATE SET status='pending',use_ai=EXCLUDED.use_ai,attempts=0,available_at=now(),lease_id=NULL,lease_until=NULL,error='',updated_at=now()
    WHERE sales_jobs.status IN('done','failed') OR (sales_jobs.status='pending' AND sales_jobs.use_ai=false AND EXCLUDED.use_ai=true)
    RETURNING id`, [uuid(id), actor, useAi === true]);
  return rows.length > 0;
}
export async function addEvent(q: Query, actor: string | null, id: string, kind: string, detail: Record<string, unknown> = {}) {
  await q(`INSERT INTO sales_events(prospect_id,actor_id,kind,detail) VALUES($1,$2,$3,$4::jsonb)`, [id, actor, kind, JSON.stringify(detail)]);
}
export async function recordContact(q: Query, actor: string, lead: LeadRow, kind: string, text: string) {
  const permissionOnly = kind === "permission";
  const rows = await q(`WITH changed AS(UPDATE sales_leads s SET first_contact_at=COALESCE(first_contact_at,now()),last_contact_at=now(),stage=CASE WHEN $3='permission' THEN 'permission_requested' WHEN $3='demonstration' THEN 'demo_sent' ELSE stage END,followup_step=CASE WHEN $3='first_followup' THEN 1 WHEN $3='second_followup' THEN 2 WHEN $3='final_followup' THEN 3 ELSE followup_step END,next_followup_at=CASE WHEN $3='permission' OR $3='final_followup' OR $3='onboarding' OR followup_step>=3 THEN NULL WHEN $3='first_followup' THEN COALESCE(first_contact_at,now())+interval '72 hours' WHEN $3='second_followup' THEN COALESCE(first_contact_at,now())+interval '7 days' ELSE COALESCE(first_contact_at,now())+interval '24 hours' END,version=version+1,updated_at=now() WHERE prospect_id=$1 AND ${activeOwner("$2")} AND contact_verified AND (consent='granted' OR ($5::boolean AND consent='permission_only')) AND stage<>'not_interested' AND (stage<>'converted' OR $3='onboarding') AND NOT EXISTS(SELECT 1 FROM prospects WHERE id=$1 AND suppressed) AND EXISTS(SELECT 1 FROM prospects p JOIN outreach_country_rules r ON r.country_code=upper(p.country) WHERE p.id=$1 AND (r.rule='permitted' OR (r.rule='consent_required' AND s.consent='granted'))) RETURNING prospect_id),logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,'CONTACT_RECORDED',jsonb_build_object('messageKind',$3::text,'text',$4::text,'channel','whatsapp_manual') FROM changed) SELECT prospect_id FROM changed`, [lead.id, actor, kind, text, permissionOnly]);
  if (!rows[0]) throw Error("Contact is not permitted for this lead.");
}
export async function issueOrder(q: Query, actor: string, lead: LeadRow, plan: string) {
  if (!lead.ownership_verified_at || !lead.demo_approved_at || !lead.handover_draft_id || lead.consent !== "granted" || lead.suppressed) throw Error("Confirm the owner, contact permission and approved demonstration before creating a payment link.");
  const quote = websitePlanQuote(plan, "yearly");
  if (quote.planId === "free") throw Error("The free plan does not need a payment link.");
  const existingPaid = await q(`SELECT 1 FROM users u JOIN organization_members m ON m.user_id=u.id AND m.active=true AND m.role='owner' WHERE lower(u.email)=$1 AND (EXISTS(SELECT 1 FROM website_plan_subscriptions w WHERE w.organization_id=m.organization_id AND (w.period_end>now() OR (w.cancel_at_period_end=false AND w.status IN('active','past_due')))) OR EXISTS(SELECT 1 FROM infrastructure_accounts i WHERE i.organization_id=m.organization_id AND i.subscription_status IN('active','past_due'))) LIMIT 1`, [lead.owner_email]);
  if (existingPaid.length) throw Error("This owner already has a paid workspace. Review their existing billing before creating another sales charge.");
  await q(`INSERT INTO sales_orders(prospect_id,reference,plan_id,amount_kobo,payer_email,created_by) SELECT $1,$3,$4,$5,$6,$2 WHERE ${activeOwner("$2")} ON CONFLICT DO NOTHING`, [lead.id, actor, "jktl_sales_" + randomUUID().replaceAll("-", ""), quote.planId, quote.amountKobo, email(lead.owner_email, true)]);
  const row = (await q(`SELECT public_id,plan_id,status FROM sales_orders WHERE prospect_id=$1 AND status IN('issued','initializing','ready','paid','disputed') ORDER BY created_at DESC LIMIT 1`, [lead.id]))[0];
  if (!row) throw Error("Could not prepare a payment link.");
  if (row.plan_id !== quote.planId) throw Error("An order already exists for another plan. Resolve it before creating a different charge.");
  await q(`UPDATE sales_leads SET stage='payment_pending',version=version+1,updated_at=now() WHERE prospect_id=$1 AND stage<>'converted'`, [lead.id]);
  return String(row.public_id);
}
