import type { Query } from "@/lib/website-plan-store";
import { createHash } from "node:crypto";
import { clean, MESSAGE_KINDS, uuid, whatsappUrl, type MessageKind } from "./model";
import { activeOwner, getLead } from "./store";
import { activeReviewer, assignedFounder, editableLead, visibleLead } from "./authority";

export async function accessibleLead(q: Query, actor: string, id: string, edit = false) {
  const rows = await q(`SELECT s.prospect_id FROM sales_leads s WHERE s.prospect_id=$1 AND ${edit ? editableLead("$2") : visibleLead("$2")}`, [uuid(id), actor]);
  if (!rows[0]) throw Error("This lead is unavailable, assigned to another preparer, or locked for review. Refresh the queue.");
  const lead = await getLead(q, id);
  if (!lead) throw Error("This lead is unavailable.");
  return lead;
}
export async function savePreparedMessage(q: Query, actor: string, id: string, version: number, text: string, kind: MessageKind, priority?: string) {
  const message = clean(text, "the prepared message", 4000, true, true);
  if (!(MESSAGE_KINDS as readonly string[]).includes(kind)) throw Error("Choose a valid message type.");
  if (priority !== undefined && !["low", "normal", "high"].includes(priority)) throw Error("Choose a valid priority.");
  const rows = await q(`WITH changed AS(UPDATE sales_leads s SET prepared_message=$4,prepared_kind=$5,prepared_by=$2,priority=COALESCE($6,priority),content_version=content_version+1,reviewed_at=NULL,reviewed_by=NULL,reviewed_content_version=NULL,version=version+1,updated_at=now()
    WHERE s.prospect_id=$1 AND s.version=$3 AND ${editableLead("$2")} RETURNING prospect_id),
    logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,'MESSAGE_PREPARED',jsonb_build_object('messageKind',$5::text,'text',$4::text) FROM changed) SELECT prospect_id FROM changed`, [uuid(id), actor, version, message, kind, priority || null]);
  if (!rows[0]) throw Error("This lead changed or is locked for review. Refresh before preparing its message.");
}
export async function submitReview(q: Query, actor: string, id: string, version: number) {
  const rows = await q(`WITH changed AS(UPDATE sales_leads s SET outreach_status='awaiting_review',prepared_by=$2,review_note='',version=version+1,updated_at=now()
    WHERE s.prospect_id=$1 AND s.version=$3 AND ${editableLead("$2")} AND length(trim(s.prepared_message))>0
    AND s.consent<>'opted_out' AND s.stage NOT IN('converted','not_interested')
    AND EXISTS(SELECT 1 FROM prospects p WHERE p.id=s.prospect_id AND p.suppressed=false)
    AND EXISTS(SELECT 1 FROM sales_demos d WHERE d.prospect_id=s.prospect_id AND d.expires_at>now())
    AND NOT EXISTS(SELECT 1 FROM sales_jobs j WHERE j.prospect_id=s.prospect_id AND j.kind='demo' AND j.status IN('pending','running')) RETURNING prospect_id),
    logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind) SELECT prospect_id,$2,'REVIEW_REQUESTED' FROM changed) SELECT prospect_id FROM changed`, [uuid(id), actor, version]);
  if (!rows[0]) throw Error("Generate a current demonstration and save a message first. Refresh if the lead changed or is closed.");
}
export async function reviewLead(q: Query, actor: string, id: string, version: number, decision: "approve" | "return", founder: string, reason: string) {
  const note = clean(reason, "the review note", 1000, decision === "return", true);
  if (!["approve", "return"].includes(decision)) throw Error("Choose a review decision.");
  if (decision === "approve") uuid(founder);
  const rows = await q(`WITH changed AS(UPDATE sales_leads s SET outreach_status=CASE WHEN $4='approve' THEN 'ready' ELSE 'preparing' END,
    assigned_to=CASE WHEN $4='approve' THEN $5::uuid ELSE assigned_to END,
    reviewed_by=CASE WHEN $4='approve' THEN $2::uuid ELSE NULL END,reviewed_at=CASE WHEN $4='approve' THEN now() ELSE NULL END,
    reviewed_content_version=CASE WHEN $4='approve' THEN content_version ELSE NULL END,
    content_version=content_version+CASE WHEN $4='return' THEN 1 ELSE 0 END,review_note=$6,version=version+1,updated_at=now()
    WHERE s.prospect_id=$1 AND s.version=$3 AND ${activeReviewer("$2")} AND s.stage<>'converted'
    AND NOT EXISTS(SELECT 1 FROM sales_outreach_attempts t WHERE t.prospect_id=s.prospect_id AND (t.state='in_progress' OR t.state='reserved' AND t.reserved_until>now()))
    AND (($4='return' AND s.outreach_status NOT IN('preparing','declined')) OR ($4='approve' AND s.outreach_status='awaiting_review' AND ${activeOwner("$5")} AND s.prepared_message<>''
      AND s.consent<>'opted_out' AND EXISTS(SELECT 1 FROM prospects p WHERE p.id=s.prospect_id AND p.suppressed=false)
      AND EXISTS(SELECT 1 FROM sales_demos d WHERE d.prospect_id=s.prospect_id AND d.expires_at>now())
      AND NOT EXISTS(SELECT 1 FROM sales_jobs j WHERE j.prospect_id=s.prospect_id AND j.kind='demo' AND j.status IN('pending','running')))) RETURNING prospect_id),
    logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,CASE WHEN $4='approve' THEN 'OUTREACH_APPROVED' ELSE 'PREPARATION_REQUESTED' END,jsonb_build_object('founder',$5::text,'note',$6::text) FROM changed) SELECT prospect_id FROM changed`, [uuid(id), actor, version, decision, decision === "approve" ? founder : null, note]);
  if (!rows[0]) throw Error("This lead changed, has unresolved outreach, or is not ready for this review. Choose an active Founder and refresh.");
}

// Permission is checked again at every tool open and completion, never inferred
// from possession of a copied URL, a review approval, or a previous browser read.
const contactAllowed = (channel: string) => `s.contact_verified AND p.suppressed=false AND s.stage NOT IN('converted','not_interested') AND
  (s.consent='granted' OR (${channel}<>'whatsapp' AND s.consent='permission_only' AND s.prepared_kind='permission')) AND
  EXISTS(SELECT 1 FROM outreach_country_rules r WHERE r.country_code=upper(p.country) AND (r.rule='permitted' OR r.rule='consent_required' AND s.consent='granted'))`;
export async function claimOutreach(q: Query, actor: string, id: string, version: number) {
  const lead = await accessibleLead(q, actor, id);
  const normal = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const phone = lead.phone.replace(/\D/g, "");
  const keys = [`business:${lead.country}:${normal(lead.business_name)}:${normal(lead.city)}`, ...(phone.length >= 8 ? [`phone:${lead.country}:${phone.slice(-9)}`] : []), ...(lead.email ? [`email:${lead.email.toLowerCase()}`] : [])].map(value => createHash("sha256").update(value).digest("hex")).sort();
  const rows = await q(`WITH locked AS(UPDATE sales_leads s SET version=version+1,updated_at=now() FROM prospects p
    WHERE p.id=s.prospect_id AND s.prospect_id=$1 AND s.version=$3 AND s.outreach_status='ready' AND ${assignedFounder("$2")} AND ${contactAllowed("'copy'")}
    AND EXISTS(SELECT 1 FROM sales_demos d WHERE d.prospect_id=s.prospect_id AND d.expires_at>now()) RETURNING s.prospect_id,s.content_version),
    reserved AS(INSERT INTO sales_outreach_attempts(prospect_id,content_version,actor_id) SELECT prospect_id,content_version,$2 FROM locked WHERE reserve_sales_contact_keys(prospect_id,$4::text[])
    ON CONFLICT(prospect_id,content_version) DO UPDATE SET actor_id=$2,state='reserved',reserved_until=now()+interval '15 minutes',opened_at=NULL,channel=NULL
    WHERE sales_outreach_attempts.state='released' OR (sales_outreach_attempts.state='reserved' AND (sales_outreach_attempts.reserved_until<=now() OR sales_outreach_attempts.actor_id=$2)) RETURNING id,prospect_id),
    logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,'OUTREACH_RESERVED',jsonb_build_object('attempt',id) FROM reserved) SELECT id FROM reserved`, [uuid(id), actor, version, keys]);
  if (!rows[0]) throw Error("Contact is not permitted, the review changed, or outreach is already reserved or recorded. Refresh the queue.");
  return String(rows[0].id);
}
export async function openOutreachTool(q: Query, actor: string, id: string, attempt: string, channel: "copy" | "whatsapp" | "call") {
  if (!["copy", "whatsapp", "call"].includes(channel)) throw Error("Choose a valid contact tool.");
  const lead = await accessibleLead(q, actor, id);
  const digits = lead.phone.replace(/\D/g, "");
  if (channel !== "copy" && !/^[1-9]\d{7,14}$/.test(digits)) throw Error("Check the international contact number before calling or using WhatsApp.");
  const rows = await q(`WITH locked AS(UPDATE sales_leads s SET updated_at=now() FROM prospects p
    WHERE p.id=s.prospect_id AND s.prospect_id=$1 AND s.outreach_status='ready' AND ${assignedFounder("$2")} AND ${contactAllowed("$4")} RETURNING s.prospect_id,s.content_version,s.prepared_message,p.phone),
    opened AS(UPDATE sales_outreach_attempts t SET state='in_progress',channel=$4,opened_at=COALESCE(opened_at,now()) FROM locked s
    WHERE t.id=$3 AND t.prospect_id=s.prospect_id AND t.content_version=s.content_version AND t.actor_id=$2 AND (t.state='in_progress' OR t.state='reserved' AND t.reserved_until>now()) RETURNING s.prepared_message,s.phone)
    SELECT * FROM opened`, [uuid(id), actor, uuid(attempt), channel]);
  if (!rows[0]) throw Error("Contact is no longer permitted or this reservation is unavailable. Refresh before contacting the business.");
  const text = String(rows[0].prepared_message), phone = String(rows[0].phone);
  return { text, url: channel === "whatsapp" ? whatsappUrl(phone, text) : channel === "call" ? "tel:+" + phone.replace(/\D/g, "") : null };
}
export async function completeOutreach(q: Query, actor: string, id: string, attempt: string) {
  const rows = await q(`WITH locked AS(SELECT s.prospect_id,s.content_version,s.prepared_message,s.prepared_kind FROM sales_leads s JOIN prospects p ON p.id=s.prospect_id
    WHERE s.prospect_id=$1 AND s.outreach_status='ready' AND ${assignedFounder("$2")} AND ${contactAllowed("'copy'")} FOR UPDATE OF s),
    sent AS(UPDATE sales_outreach_attempts t SET state='contacted',contacted_at=now() FROM locked s
    WHERE t.id=$3 AND t.prospect_id=s.prospect_id AND t.content_version=s.content_version AND t.actor_id=$2 AND t.state='in_progress' RETURNING t.prospect_id,t.channel),
    changed AS(UPDATE sales_leads s SET outreach_status='contacted',first_contact_at=COALESCE(first_contact_at,now()),last_contact_at=now(),next_followup_at=CASE WHEN s.prepared_kind IN('permission','final_followup','onboarding') THEN NULL ELSE now()+interval '3 days' END,version=version+1,updated_at=now()
      FROM sent t WHERE s.prospect_id=t.prospect_id RETURNING s.prospect_id,s.prepared_message,s.prepared_kind,t.channel),
    logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,'CONTACT_RECORDED',jsonb_build_object('attempt',$3::text,'text',prepared_message,'messageKind',prepared_kind,'channel',channel) FROM changed) SELECT prospect_id FROM changed`, [uuid(id), actor, uuid(attempt)]);
  if (!rows[0]) {
    // A response lost after commit may safely be retried, without a second event.
    if ((await q(`SELECT id FROM sales_outreach_attempts WHERE id=$1 AND prospect_id=$2 AND actor_id=$3 AND state='contacted' AND ${activeOwner("$3")}`, [uuid(attempt), uuid(id), actor]))[0]) return;
    throw Error("Contact is not permitted or this attempt is unavailable. Check its outcome before retrying.");
  }
}
export async function releaseOutreach(q: Query, actor: string, id: string, attempt: string, reason: string) {
  const note = clean(reason, "why no contact was made", 1000, true, true);
  if (note.length < 10) throw Error("Describe why no message or call was made before releasing this reservation.");
  const rows = await q(`WITH changed AS(UPDATE sales_outreach_attempts t SET state='released' FROM sales_leads s WHERE t.id=$3 AND t.prospect_id=$1 AND s.prospect_id=t.prospect_id AND t.actor_id=$2 AND t.state IN('reserved','in_progress') AND ${activeOwner("$2")} RETURNING t.prospect_id),
    released_keys AS(DELETE FROM sales_outreach_contact_keys k WHERE k.prospect_id IN(SELECT prospect_id FROM changed) AND NOT EXISTS(SELECT 1 FROM sales_outreach_attempts t WHERE t.prospect_id=k.prospect_id AND t.id<>$3 AND (t.state IN('contacted','in_progress') OR t.state='reserved' AND t.reserved_until>now()))),
    logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,'OUTREACH_NOT_SENT',jsonb_build_object('attempt',$3::text,'reason',$4::text) FROM changed) SELECT prospect_id FROM changed`, [uuid(id), actor, uuid(attempt), note]);
  if (!rows[0]) throw Error("This reservation is unavailable or contact has already been recorded.");
}
export async function updateConversation(q: Query, actor: string, id: string, version: number, input: { notes: string; followUp: string; status: string }) {
  const notes = clean(input.notes, "conversation notes", 5000, false, true);
  if (!["contacted", "interested", "payment_pending", "declined"].includes(input.status)) throw Error("Choose a valid conversation status. Conversion requires verified payment and owner authorization.");
  const date = input.followUp ? new Date(input.followUp) : null;
  if (date && (!Number.isFinite(date.getTime()) || date.getTime() < Date.now() - 86400000)) throw Error("Choose a current or future follow-up date.");
  const rows = await q(`WITH changed AS(UPDATE sales_leads s SET notes=$4,next_followup_at=CASE WHEN $6='declined' OR consent<>'granted' THEN NULL ELSE $5::timestamptz END,outreach_status=$6,
    stage=CASE WHEN $6='declined' THEN 'not_interested' WHEN $6='interested' THEN 'interested' WHEN $6='payment_pending' THEN 'payment_pending' ELSE stage END,version=version+1,updated_at=now()
    WHERE s.prospect_id=$1 AND s.version=$3 AND ${assignedFounder("$2")} AND s.outreach_status IN('contacted','interested','payment_pending')
    AND ($6<>'payment_pending' OR EXISTS(SELECT 1 FROM sales_orders o WHERE o.prospect_id=s.prospect_id AND o.status IN('issued','initializing','ready','paid')))
    AND NOT EXISTS(SELECT 1 FROM sales_outreach_attempts t WHERE t.prospect_id=s.prospect_id AND t.state='in_progress') RETURNING prospect_id),
    stopped AS(UPDATE prospects SET suppressed=true,next_outreach_at=NULL WHERE id IN(SELECT prospect_id FROM changed) AND $6='declined'),
    logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,'CONVERSATION_UPDATED',jsonb_build_object('status',$6::text,'followUp',$5::text,'notes',$4::text) FROM changed) SELECT prospect_id FROM changed`, [uuid(id), actor, version, notes, date?.toISOString() || null, input.status]);
  if (!rows[0]) throw Error("This conversation changed or is not assigned to you. Record the outreach outcome and refresh first.");
}
/** Opt-outs must take effect even while a lead is under review or reserved. */
export async function recordOptOut(q: Query, actor: string, id: string, reason: string) {
  const evidence = clean(reason, "the opt-out evidence", 1000, true, true);
  if (evidence.length < 10) throw Error("Record who requested no further contact and when.");
  const rows = await q(`WITH changed AS(UPDATE sales_leads s SET consent='opted_out',consent_evidence=$3,stage='not_interested',outreach_status='declined',next_followup_at=NULL,version=version+1,updated_at=now()
    WHERE s.prospect_id=$1 AND s.stage<>'converted' AND ${visibleLead("$2")} RETURNING s.prospect_id),
    stopped AS(UPDATE prospects SET suppressed=true,next_outreach_at=NULL WHERE id IN(SELECT prospect_id FROM changed)),
    logged AS(INSERT INTO sales_events(prospect_id,actor_id,kind,detail) SELECT prospect_id,$2,'CONTACT_OPT_OUT',jsonb_build_object('evidence',$3::text) FROM changed) SELECT prospect_id FROM changed`, [uuid(id), actor, evidence]);
  if (!rows[0]) throw Error("This lead is unavailable.");
}
