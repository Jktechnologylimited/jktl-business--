import type { Query } from "@/lib/website-plan-store";
import { addBillingCycle } from "@/lib/billing";
import { uuid } from "./model";

const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
/** Input is exclusively a signed webhook or server-to-server Paystack verify result. */
export async function recordVerifiedSale(q: Query, data: Record<string, unknown>) {
  const metadata = object(data.metadata), customer = object(data.customer);
  const reference = String(data.reference || "");
  if (!/^jktl_sales_[a-f0-9]{32}$/.test(reference)) throw Error("Unknown sales payment reference.");
  const order = (await q(`SELECT * FROM sales_orders WHERE reference=$1`, [reference]))[0];
  if (!order) throw Error("Unknown sales order.");
  const paidAt = new Date(String(data.paid_at || "")), transaction = String(data.id || "");
  if (data.status !== "success" || data.currency !== "NGN" || !Number.isSafeInteger(Number(data.amount)) || Number(data.amount) !== Number(order.amount_kobo) || metadata.type !== "sales_plan" || metadata.orderId !== order.id || metadata.planId !== order.plan_id || String(customer.email || "").toLowerCase() !== order.payer_email || !/^[0-9]{1,30}$/.test(transaction) || !Number.isFinite(paidAt.getTime()) || paidAt.getTime() > Date.now() + 300000) throw Error("Sales payment verification mismatch.");
  if (order.provider_transaction_id && order.provider_transaction_id !== transaction) throw Error("A different transaction is already attached to this order.");
  if (["refunded", "disputed"].includes(String(order.status))) return { duplicate: true, held: true };
  const held = order.risk_hold === true || order.status === "void" || !order.terms_accepted_at || paidAt > new Date(String(order.expires_at));
  const rows = await q(`WITH paid AS(UPDATE sales_orders SET status='paid',provider_transaction_id=$2,provider_customer_code=$3,paid_at=$4,activation_state=CASE WHEN $5::boolean THEN 'manual_review' ELSE 'awaiting_owner' END,risk_hold=$5,risk_note=CASE WHEN $5::boolean THEN 'Payment requires review: late, voided, unaccepted or already held order.' ELSE risk_note END,updated_at=now() WHERE reference=$1 AND paid_at IS NULL RETURNING prospect_id,id),
  jobs AS(INSERT INTO sales_jobs(prospect_id,kind) SELECT prospect_id,'invite' FROM paid WHERE $5::boolean=false UNION ALL SELECT prospect_id,'activate' FROM paid WHERE $5::boolean=false ON CONFLICT DO NOTHING),
  logged AS(INSERT INTO sales_events(prospect_id,kind,detail) SELECT prospect_id,'PAYMENT_VERIFIED',jsonb_build_object('order',id,'reference',$1::text,'held',$5::boolean) FROM paid) SELECT id FROM paid`, [reference, transaction, String(customer.customer_code || "").slice(0, 100), paidAt.toISOString(), held]);
  return { duplicate: rows.length === 0, held };
}
export async function recordSaleRisk(q: Query, event: string, data: Record<string, unknown>) {
  const transaction = object(data.transaction), reference = String(transaction.reference || data.reference || "");
  if (!/^jktl_sales_[a-f0-9]{32}$/.test(reference)) return false;
  const order = (await q(`SELECT id,prospect_id,organization_id,status FROM sales_orders WHERE reference=$1`, [reference]))[0];
  if (!order) return false;
  if (event !== "refund.processed" && !event.startsWith("charge.dispute.")) return false;
  let amount = 0, refundId = "";
  if (event === "refund.processed") {
    amount = Number(data.amount); refundId = String(data.id || "");
    if (data.currency !== "NGN" || !Number.isSafeInteger(amount) || amount <= 0 || !/^[0-9]{1,30}$/.test(refundId)) throw Error("Refund requires verified NGN amount and provider refund identity.");
  }
  // Refund insertion and net receipt adjustment commit together. A retry cannot
  // lose an adjustment or apply the same provider refund twice.
  await q(`WITH refund AS(INSERT INTO sales_refunds(provider_refund_id,order_id,amount_kobo) SELECT $4,$5,$3 WHERE $4<>'' ON CONFLICT DO NOTHING RETURNING amount_kobo),
  delta AS(SELECT COALESCE(sum(amount_kobo),0)::bigint amount FROM refund),
  changed AS(UPDATE sales_orders SET refunded_kobo=LEAST(amount_kobo,refunded_kobo+(SELECT amount FROM delta)),status=CASE WHEN $2='refund.processed' THEN CASE WHEN refunded_kobo+(SELECT amount FROM delta)>=amount_kobo THEN 'refunded' ELSE status END ELSE 'disputed' END,risk_hold=true,risk_note=$2,activation_state='manual_review',updated_at=now() WHERE reference=$1 AND ($4='' OR EXISTS(SELECT 1 FROM refund)) RETURNING prospect_id,organization_id),
  paused AS(UPDATE sales_leads SET stage='negotiating',next_followup_at=NULL,updated_at=now() WHERE prospect_id IN(SELECT prospect_id FROM changed)),
  grants AS(UPDATE website_plan_subscriptions s SET status='past_due',cancel_at_period_end=true WHERE organization_id IN(SELECT organization_id FROM changed) AND EXISTS(SELECT 1 FROM website_plan_payments p WHERE p.organization_id=s.organization_id AND p.reference=$1 AND p.paid_at=s.last_paid_at))
  INSERT INTO sales_events(prospect_id,kind,detail) SELECT prospect_id,'PAYMENT_REVIEW',jsonb_build_object('reference',$1::text,'event',$2::text) FROM changed`, [reference, event, amount, refundId, order.id]);
  return true;
}
/** Atomic grant into the existing website payment/entitlement ledger. Customer
 * identity, ownership, publication approval and signed payment must all agree. */
export async function activateSaleForDraft(q: Query, draftId: string) {
  const input = uuid(draftId);
  const order = (await q(`SELECT o.*,d.organization_id target_org,d.site_id,d.state draft_state,p.suppressed,s.consent,s.demo_approved_at,s.ownership_verified_at,d.owner_email FROM sales_orders o JOIN sales_leads s ON s.prospect_id=o.prospect_id JOIN prospects p ON p.id=s.prospect_id JOIN client_website_drafts d ON d.id=s.handover_draft_id WHERE d.id=$1 AND o.status='paid' ORDER BY o.paid_at DESC LIMIT 1`, [input]))[0];
  if (!order || order.draft_state !== "CLAIMED" || order.activation_state === "active") return { activated: false };
  if (order.risk_hold || order.suppressed || order.consent !== "granted" || !order.demo_approved_at || !order.ownership_verified_at || order.owner_email !== order.payer_email) return { activated: false };
  const paidAt = new Date(String(order.paid_at)), end = addBillingCycle(paidAt, "yearly");
  const rows = await q(`WITH eligible AS MATERIALIZED(SELECT o.*,d.organization_id org,d.site_id FROM sales_orders o JOIN sales_leads l ON l.prospect_id=o.prospect_id JOIN client_website_drafts d ON d.id=l.handover_draft_id JOIN prospects p ON p.id=l.prospect_id WHERE o.id=$1 AND o.status='paid' AND o.risk_hold=false AND o.activation_state<>'active' AND d.state='CLAIMED' AND d.owner_email=o.payer_email AND l.ownership_verified_at IS NOT NULL AND l.demo_approved_at IS NOT NULL AND l.consent='granted' AND p.suppressed=false AND $2::timestamptz>now()
  AND EXISTS(SELECT 1 FROM business_websites site WHERE site.id=d.site_id AND site.organization_id=d.organization_id AND to_jsonb(site)->>'deleted_at' IS NULL AND to_jsonb(site)->>'purged_at' IS NULL)
  AND NOT EXISTS(SELECT 1 FROM infrastructure_accounts i WHERE i.organization_id=d.organization_id AND i.subscription_status IN('active','past_due'))
  AND NOT EXISTS(SELECT 1 FROM website_plan_subscriptions w WHERE w.organization_id=d.organization_id AND (w.period_end>now() OR w.cancel_at_period_end=false)) FOR UPDATE OF o),
  payment AS(INSERT INTO website_plan_payments(reference,organization_id,plan_id,interval,amount_kobo,currency,paid_at,period_end,provider_transaction_id)
  SELECT reference,org,plan_id,'yearly',amount_kobo,'NGN',paid_at,$2,provider_transaction_id FROM eligible ON CONFLICT DO NOTHING RETURNING *),
  grant_plan AS(INSERT INTO website_plan_subscriptions(organization_id,plan_id,interval,status,period_end,first_paid_at,last_paid_at,provider_plan_code,customer_code,cancel_at_period_end)
  SELECT p.organization_id,p.plan_id,'yearly','active',p.period_end,p.paid_at,p.paid_at,'',e.provider_customer_code,true FROM payment p JOIN eligible e ON e.reference=p.reference
  ON CONFLICT(organization_id) DO UPDATE SET plan_id=EXCLUDED.plan_id,interval='yearly',status='active',period_end=EXCLUDED.period_end,last_paid_at=EXCLUDED.last_paid_at,cancel_at_period_end=true,provider_plan_code='',subscription_code=NULL,email_token=NULL WHERE website_plan_subscriptions.period_end<=now() AND website_plan_subscriptions.cancel_at_period_end=true RETURNING organization_id),
  official AS(UPDATE business_websites SET published=true,updated_at=now() WHERE id IN(SELECT e.site_id FROM eligible e JOIN grant_plan g ON g.organization_id=e.org) AND to_jsonb(business_websites)->>'deleted_at' IS NULL AND to_jsonb(business_websites)->>'purged_at' IS NULL RETURNING id,organization_id,subdomain),
  completed AS(UPDATE sales_orders o SET activation_state='active',activated_at=now(),organization_id=e.org,updated_at=now() FROM eligible e WHERE o.id=e.id AND EXISTS(SELECT 1 FROM official f WHERE f.organization_id=e.org) RETURNING o.prospect_id),
  converted AS(UPDATE sales_leads SET stage='converted',next_followup_at=NULL,version=version+1,updated_at=now() WHERE prospect_id IN(SELECT prospect_id FROM completed) RETURNING prospect_id),
  prospect AS(UPDATE prospects p SET status='converted',next_outreach_at=NULL,account_organization_id=e.org FROM eligible e WHERE p.id IN(SELECT prospect_id FROM completed) AND p.id=e.prospect_id),
  logged AS(INSERT INTO sales_events(prospect_id,kind,detail) SELECT prospect_id,'ACTIVATED',jsonb_build_object('reference',$3::text) FROM converted)
  SELECT subdomain,organization_id FROM official`, [order.id, end.toISOString(), order.reference]);
  if (!rows[0]) {
    await q(`UPDATE sales_orders SET activation_state='manual_review',risk_note='Existing subscription, expired coverage or a conflicting grant requires review. No existing paid plan was overwritten.' WHERE id=$1 AND activation_state<>'active'`, [order.id]);
    return { activated: false, review: true };
  }
  return { activated: true, subdomain: String(rows[0].subdomain), organizationId: String(rows[0].organization_id) };
}
