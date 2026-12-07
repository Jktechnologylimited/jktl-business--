import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID, createHash, createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { load } from "./fixtures/lifecycle-db.mjs";
import * as catalog from "../src/lib/website-templates.ts";
import * as pricing from "../src/lib/website-pricing.ts";
import * as subdomain from "../src/lib/subdomain.ts";
const address = load("src/lib/websites/model.ts", { "@/lib/subdomain": subdomain });
const model = load("src/lib/sales/model.ts", { "@/lib/website-templates": catalog, "@/lib/website-pricing": pricing });
const store = load("src/lib/sales/store.ts", { "./model": model, "@/lib/website-pricing": pricing });
const payments = load("src/lib/sales/payments.ts", { "./model": model, "@/lib/billing": load("src/lib/billing.ts") });
const draftModel = load("src/lib/client-websites/model.ts", { "@/lib/website-templates": catalog, "@/lib/subdomain": subdomain });
const draftStore = load("src/lib/client-websites/store.ts", { "./model": draftModel, "@/lib/website-templates": catalog });
const claim = load("src/lib/client-websites/claim.ts", { "./model": draftModel, "@/lib/subdomain": subdomain });
const content = load("src/lib/sales/content.ts", { "@/lib/website-templates": catalog });
const discovery = load("src/lib/sales/discovery.ts", { "./model": model });
const lead = (suffix = "") => ({ businessName: "Cedar Clinic " + suffix, category: "Medical spa", country: "NG", city: "Lagos", state: "Lagos", address: "12 Test Road", phone: "+234800" + suffix.padStart(7, "0"), email: `public${suffix}@example.test`, website: "", templateId: "aurelia-med-spa" });
async function fixture() {
  const db = new PGlite();
  let sqlTail = Promise.resolve();
  const q = (text, params = []) => {
    const next = sqlTail.then(async () => {
      if (process.env.JKTL_SALES_DEBUG) console.error("SQL", text.slice(0,110));
      const rows = (await db.query(text,params)).rows;
      if (process.env.JKTL_SALES_DEBUG) console.error("DONE", text.slice(0,110));
      return rows;
    });
    sqlTail = next.then(() => {}, () => {});
    return next;
  };
  const migrationRoot = new URL("../migrations/", import.meta.url);
  for (const name of readdirSync(migrationRoot).filter(n => n.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(name, migrationRoot), "utf8").replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/g, ""));
  await db.exec(readFileSync(new URL("083_sales_engine.sql", migrationRoot), "utf8"));
  const actor = { id: randomUUID(), role: "owner", name: "Owner", permissions: {} }, support = randomUUID();
  await q(`INSERT INTO admin_users(id,name,email,password_hash,role) VALUES($1,'Owner','owner@example.test','test','owner'),($2,'Support','support@example.test','test','support')`, [actor.id, support]);
  let allowed = true, initCalls = 0;
  const notices = [], provider = { configured: true, ambiguous: false, result: null }, invalidations = [], usage = [], afterJobs = [];
  const ai = { enabled: false, result: null, calls: 0, requests: [], before: null };
  const aiTransport = { isDeepSeekConfigured: () => ai.enabled, chatComplete: async input => {
    ai.calls++; ai.requests.push(input); if (ai.before) await ai.before();
    const data = JSON.parse(input.messages.at(-1).content);
    return data.text ? { ok:true,content:JSON.stringify({text:data.text}),toolCalls:[],usage:{inputTokens:20,cachedInputTokens:0,outputTokens:20},model:'explicit-test-fixture',latencyMs:0,finishReason:'stop' } : ai.result || { ok:false,error:'Explicit fixture provider failure',retryable:true };
  } };
  const service = load("src/lib/sales/service.ts", {
    "server-only": {}, "@/lib/db/client": { getSql: () => ({ query: q }) },
    "@/lib/admin-session": { requireAdminCapability: async cap => { assert.equal(cap, "run_lead_engine"); if (!allowed) throw Error("Unauthorized"); return actor; } },
    "@/lib/security/auth-rate-limit": { authRateLimit: async () => {} },
    "@/lib/client-websites/store": draftStore, "@/lib/websites/model": address,
    "@/lib/template-selection": { templateBusinessType: () => "aesthetics" }, "@/lib/website-templates": catalog,
    "@/lib/paystack": { isPaystackConfigured: () => provider.configured, initializeDomainPayment: async input => { initCalls++; provider.input = input; if (provider.ambiguous) throw Error("timeout after provider accepted"); return { reference: input.reference, authorizationUrl: "https://checkout.paystack.com/test-fixture", accessCode: "fixture" }; }, verifyTransaction: async () => { if (!provider.result) throw Error("Payment not confirmed"); return provider.result; } },
    "./model": model, "./store": store, "./payments": payments, "next/cache": { revalidatePath: path => invalidations.push(path) },
  });
  const jobs = load("src/lib/sales/jobs.ts", {
    "server-only": {}, "node:crypto": { randomUUID },
    "@/lib/deepseek": aiTransport,
    "@/lib/ai/pricing": { aiUsageCostKobo: () => 0 },
    "@/lib/client-websites/service": { sendInvitationForOwner: async (owner, id, revision) => { const hash = createHash("sha256").update(id).digest("hex"); await draftStore.prepareInvitation(q, owner, id, revision, hash); await draftStore.invitationDelivery(q, owner, id, hash, "ACCEPTED"); notices.push({ id, hash }); } },
    "./store": store, "./model": model, "./service": service, "./content": content,
  });
  const actions = load("src/lib/actions/sales-actions.ts", {
    "next/cache": { revalidatePath: path => invalidations.push(path) }, "next/server": { after: fn => afterJobs.push(fn) },
    "@/lib/deepseek": aiTransport, "@/lib/ai/pricing": { aiUsageCostKobo: () => 0 },
    "@/lib/sales/service": service, "@/lib/sales/store": store, "@/lib/sales/model": model,
    "@/lib/sales/discovery": discovery, "@/lib/sales/jobs": jobs,
  });
  async function add(suffix = "") { await store.importLeads(q, actor.id, [lead(suffix)], "Business supplied details with permission"); const row = (await store.listLeads(q, { search: "Cedar Clinic " + suffix })).rows[0]; return row ? store.getLead(q,row.id) : undefined; }
  async function permitted(row) { await store.updateLead(q, actor.id, row.id, row.version, { identity: { businessName: row.business_name, category: row.category, country: row.country, city: row.city, state: row.state, phone: row.phone, email: row.email, address: row.address, website: row.website, templateId: row.template_id }, requirements: { appointments: true, payments: true, active: true }, consent: "granted", evidence: "Owner authorized WhatsApp contact on the recorded call.", contactVerified: true, notes: "Discussed a website\nNext step: content review", stage: "qualified", assignedTo: actor.id }); return store.getLead(q, row.id); }
  async function prepared(suffix = "") {
    let row = await permitted(await add(suffix)); await store.queueDemos(q, actor.id, [row.id], false); await jobs.runSalesJobs(); row = await store.getLead(q, row.id);
    const draft = await service.approveOwner(actor.id, row.id, row.version, { name: "Confirmed Owner", email: `private${suffix}@example.test`, evidence: "Business owner authorized this account and approved the content.", approved: true });
    row = await store.getLead(q, row.id); const token = await store.issueOrder(q, actor.id, row, "growth");
    return { row, draft, token };
  }
  async function paidOrder(token) {
    await service.checkout(token, true);
    const order = (await q(`SELECT * FROM sales_orders WHERE public_id=$1`, [token]))[0];
    const data = { status: "success", reference: order.reference, id: "12345" + Math.floor(Math.random()*1000000), currency: "NGN", amount: Number(order.amount_kobo), paid_at: new Date().toISOString(), metadata: { type: "sales_plan", orderId: order.id, planId: order.plan_id }, customer: { email: order.payer_email, customer_code: "CUS_fixture" } };
    return { order, data };
  }
  return { db, q, actor, support, service, jobs, actions, notices, provider, invalidations, usage, ai, afterJobs, add, permitted, prepared, paidOrder, initCalls: () => initCalls, deny: () => { allowed = false; } };
}

function aiFixture(name) {
  // These are test fixtures, not actual provider responses or business claims.
  return { ok:true,content:JSON.stringify({
    headline:'A personal conversation about your skin.',
    intro:`At ${name}, make space for the questions that matter to you. Explore a considered approach to skin care and discuss your options at your own pace.`,
    aboutTitle:'Care begins with your questions.',
    aboutText:`Every conversation at ${name} begins with listening. Share what you would like to explore and ask for clear information about the options available. Take your time before choosing a suitable next step.`,
    featureTitle:'Your next step, clearly explained.',
    featureText:'Discuss your goals and questions, review the information offered and decide whether a further conversation would be useful.',
    contactTitle:'Start with a conversation.',
    contactText:'Contact the business to discuss its current services and whether a consultation is appropriate for you.',
    seoTitle:`${name} | Personal skin care`,
    seoDescription:`Explore personal skin care at ${name}, with clear information about the options available and an invitation to discuss your questions.`,
  }),toolCalls:[],usage:{inputTokens:200,cachedInputTokens:0,outputTokens:350},model:'explicit-test-fixture',latencyMs:0,finishReason:'stop' };
}

test("core sale works without Google: manual add, selected template, AI demo, private link, authorized message, payment and owner activation", async () => {
  const f = await fixture();
  try {
    const added = await f.actions.importSalesLeadsAction([lead("41")], "Business supplied its details and authorized a demonstration.", true);
    assert.equal(added.ok,true); assert.equal(added.ids.length,1);
    let row = await store.getLead(f.q,added.ids[0]); f.ai.enabled=true; f.ai.result=aiFixture(row.business_name);
    const templateId=catalog.websiteTemplates.find(template=>template.sourceId&&template.kind!=="blank").id;
    assert.ok(model.templateOptions().some(template=>template.id===templateId));
    const generated = await f.actions.generateSalesDemoAction(row.id,true,{version:row.version,changes:{identity:{...lead("41"),templateId},requirements:{appointments:true,payments:true},consent:"granted",evidence:"Owner expressly authorized WhatsApp contact and the demonstration.",contactVerified:true,notes:"Discussed a website\nOwner will review the copy.",stage:"qualified",assignedTo:f.actor.id}});
    assert.equal(generated.ok,true); assert.equal(generated.state,"ready"); assert.equal(generated.mode,"ai_assisted"); assert.equal(f.ai.calls,1);
    row=await store.getLead(f.q,row.id); assert.equal(row.template_id,templateId);
    const demo=await f.service.publicDemo(row.demo_public_id), fixtureCopy=JSON.parse(f.ai.result.content);
    assert.equal(demo.document.headline,fixtureCopy.headline); assert.equal(demo.document.seoTitle,fixtureCopy.seoTitle);
    assert.equal(demo.document.brandName,row.business_name); assert.equal(demo.document.demoContent,true);
    assert.deepEqual(demo.document.offerings,model.buildDemo(row).offerings);
    assert.ok(!JSON.stringify(f.ai.requests).includes("public41@example.test"));
    const repeated=await f.actions.generateSalesDemoAction(row.id,true); assert.equal(repeated.url,generated.url); assert.equal(f.ai.calls,1);
    const draftMessage=await f.actions.prepareSalesMessageAction(row.id,"demonstration");
    assert.equal(draftMessage.ok,true); assert.equal(draftMessage.canContact,true); assert.ok(draftMessage.text.includes(generated.url)); assert.ok(draftMessage.text.includes(row.business_name));
    assert.equal((await f.actions.recordSalesContactAction(row.id,"demonstration",draftMessage.text)).ok,true);
    row=await store.getLead(f.q,row.id);
    const approval=await f.actions.approveSalesOwnerAction(row.id,row.version,{name:"Authorized Owner",email:"private-sale@example.test",evidence:"Owner approved the business identity, services, photographs and copy.",approved:true});
    assert.equal(approval.ok,true);
    assert.equal((await f.actions.generateSalesDemoAction(row.id,true)).ok,false);
    const paymentLink=await f.actions.issueSalesPaymentAction(row.id,"growth"); assert.equal(paymentLink.ok,true);
    const token=new URL(paymentLink.url).pathname.split('/').at(-1);
    assert.equal((await f.actions.startSalesCheckoutAction(token,true)).ok,true);
    const order=(await f.q("SELECT * FROM sales_orders WHERE public_id=$1",[token]))[0];
    assert.equal(f.provider.input.amountKobo,pricing.websitePlanQuote("growth","yearly").amountKobo);
    const verified={status:"success",reference:order.reference,id:"410001",currency:"NGN",amount:Number(order.amount_kobo),paid_at:new Date().toISOString(),metadata:{type:"sales_plan",orderId:order.id,planId:order.plan_id},customer:{email:order.payer_email,customer_code:"CUS_fixture"}};
    f.provider.result=verified;
    assert.equal((await f.actions.checkSalesPaymentAction(token)).paid,true);
    while(f.afterJobs.length)await f.afterJobs.shift()();
    assert.equal(f.notices.length,1); assert.equal(Number((await f.q("SELECT count(*) n FROM organizations"))[0].n),0);
    assert.equal(JSON.stringify(await f.service.publicOrder(token)).includes(order.payer_email),false);
    const accepted=await claim.claimWebsite(f.q,{hash:f.notices[0].hash,revision:0,subdomain:"core-sales-example",siteId:randomUUID(),userId:randomUUID(),organizationId:randomUUID(),passwordHash:"explicit-fixture-hash"});
    await f.jobs.runSalesOrderJobs(order.reference);
    row=await store.getLead(f.q,row.id); assert.equal(row.stage,"converted"); assert.equal(row.activation_state,"active");
    const site=(await f.q("SELECT * FROM business_websites WHERE id=$1",[accepted.siteId]))[0];
    assert.equal(site.published,true); assert.equal(site.document.headline,fixtureCopy.headline); assert.equal(site.document.demoContent,false);
    assert.equal(await f.service.publicDemo(row.demo_public_id),null);
    assert.equal((await f.actions.generateSalesDemoAction(row.id,true)).ok,false);
    await f.service.handleSalesEvent("charge.success",verified); await f.jobs.runSalesOrderJobs(order.reference);
    assert.equal(Number((await f.q("SELECT count(*) n FROM website_plan_payments WHERE reference=$1",[order.reference]))[0].n),1);
    assert.equal(f.notices.length,1);
  } finally { await f.db.close(); }
});

test("AI failure keeps a useful preview; later personalization preserves its link and rejects stale content", async () => {
  const f=await fixture();
  try {
    let row=await f.add("42"); f.ai.enabled=true;
    const fallback=await f.actions.generateSalesDemoAction(row.id,true); assert.equal(fallback.ok,true); assert.equal(fallback.mode,"template");
    row=await store.getLead(f.q,row.id); const originalId=row.demo_public_id;
    f.ai.result=aiFixture(row.business_name); const improved=await f.actions.generateSalesDemoAction(row.id,true);
    assert.equal(improved.mode,"ai_assisted"); assert.equal(improved.url,fallback.url); assert.equal(f.ai.calls,2);
    row=await store.getLead(f.q,row.id); assert.equal(row.demo_public_id,originalId);
    let second=await f.add("43"); f.ai.result=null; await f.actions.generateSalesDemoAction(second.id,true);
    second=await store.getLead(f.q,second.id); const before=await f.service.publicDemo(second.demo_public_id);
    f.ai.result=aiFixture(second.business_name); f.ai.before=()=>f.q("UPDATE sales_leads SET notes='Business requested a review',version=version+1 WHERE prospect_id=$1",[second.id]);
    const raced=await f.actions.generateSalesDemoAction(second.id,true); assert.equal(raced.state,"queued");
    const after=await f.service.publicDemo(second.demo_public_id); assert.deepEqual(after.document,before.document);
    f.deny(); assert.equal((await f.actions.generateSalesDemoAction(second.id,true)).ok,false);
  } finally { await f.db.close(); }
});

test("owner acceptance before payment never grants or publishes; later verified payment completes the same handover", async () => {
  const f=await fixture();
  try {
    const {row,draft,token}=await f.prepared("44"),hash=createHash("sha256").update("explicit early owner fixture").digest("hex");
    await draftStore.prepareInvitation(f.q,f.actor.id,draft,0,hash); await draftStore.invitationDelivery(f.q,f.actor.id,draft,hash,"ACCEPTED");
    const accepted=await claim.claimWebsite(f.q,{hash,revision:0,subdomain:"owner-first-example",siteId:randomUUID(),userId:randomUUID(),organizationId:randomUUID(),passwordHash:"explicit-fixture-hash"});
    assert.equal((await f.service.activateSalesHandover(draft)).activated,false);
    assert.equal((await f.q("SELECT published FROM business_websites WHERE id=$1",[accepted.siteId]))[0].published,false);
    assert.equal(Number((await f.q("SELECT count(*) n FROM website_plan_payments"))[0].n),0);
    const {order,data}=await f.paidOrder(token); await f.service.handleSalesEvent("charge.success",data); await f.jobs.runSalesOrderJobs(order.reference);
    assert.equal((await store.getLead(f.q,row.id)).activation_state,"active");
    assert.equal((await f.q("SELECT published FROM business_websites WHERE id=$1",[accepted.siteId]))[0].published,true);
    assert.equal(f.notices.length,0);
  } finally {await f.db.close();}
});

test("authorized import deduplicates concurrent work, excludes existing customers, paginates and makes no tenants", async () => {
  const f = await fixture();
  try {
    const batches = await Promise.all([store.importLeads(f.q, f.actor.id, [lead("1"), lead("1")], "Authorized fixture"), store.importLeads(f.q, f.actor.id, [lead("1")], "Authorized fixture")]);
    assert.equal(batches.reduce((n, r) => n+r.imported, 0), 1);
    assert.equal(Number((await f.q("SELECT count(*) n FROM organizations"))[0].n), 0);
    await store.importLeads(f.q, f.actor.id, Array.from({ length: 30 }, (_, i) => lead(String(i+2))), "Authorized fixture");
    const first = await store.listLeads(f.q, {}), second = await store.listLeads(f.q, { page: 1 });
    assert.equal(first.rows.length, 25); assert.equal(first.hasMore, true); assert.equal(second.rows.length, 6);
    assert.ok(!first.rows.some(row => second.rows.some(other => other.id === row.id)));
    assert.equal((await store.importLeads(f.q, f.support, [lead("77")], "Authorized fixture")).imported, 0);
    f.deny(); assert.equal((await f.actions.importSalesLeadsAction([lead("88")], "Authorized fixture", true)).ok, false);
    assert.equal((await f.actions.processSalesJobsAction()).ok, false);
  } finally { await f.db.close(); }
});

test("demonstrations are durable and view-only; consent, opt-outs and follow-ups fail closed", async () => {
  const f = await fixture();
  try {
    let row = await f.add();
    await store.queueDemos(f.q, f.actor.id, [row.id, row.id], false); await f.jobs.runSalesJobs(); await f.jobs.runSalesJobs();
    row = await store.getLead(f.q, row.id);
    assert.equal(Number((await f.q("SELECT count(*) n FROM sales_demos"))[0].n), 1);
    const demo = await f.service.publicDemo(row.demo_public_id);
    assert.equal(demo.document.brandName, row.business_name); assert.equal(demo.document.contactDetails, undefined);
    assert.equal(JSON.stringify(demo).includes("private@example.test"), false);
    assert.equal(model.salesMessage(row, "permission", "https://business.jktl.com.ng").canContact, false);
    await assert.rejects(() => store.recordContact(f.q, f.actor.id, row, "introduction", "not permitted"));
    row = await f.permitted(row);
    assert.equal(model.permission({ ...row, consent: "permission_only", country_rule: "consent_required" }, "permission"), false);
    // Contact edits revoke the previous demo, preventing stale public details.
    assert.equal(row.demo_public_id, null); assert.match(row.notes, /\nNext step/);
    await store.queueDemos(f.q, f.actor.id, [row.id], false); await f.jobs.runSalesJobs(); row = await store.getLead(f.q, row.id);
    await store.recordContact(f.q, f.actor.id, row, "introduction", "A reviewed message, sent manually.");
    row = await store.getLead(f.q, row.id); assert.ok(row.next_followup_at);
    const previous = row.version;
    await store.updateLead(f.q, f.actor.id, row.id, previous, { identity: lead(), requirements: {}, consent: "opted_out", evidence: "Asked us to stop", contactVerified: true, notes: "No further contact", stage: "not_interested", assignedTo: f.actor.id });
    row = await store.getLead(f.q, row.id);
    assert.equal(row.next_followup_at, null); assert.equal(await f.service.publicDemo(demo.public_id || "00000000-0000-0000-0000-000000000000"), null);
    assert.equal(model.salesMessage(row, "introduction", "https://business.jktl.com.ng").whatsapp, null);
    await assert.rejects(() => store.updateLead(f.q, f.actor.id, row.id, previous, { identity: lead(), requirements: {}, consent: "opted_out", evidence: "Asked us to stop", contactVerified: true, notes: "", stage: "not_interested", assignedTo: f.actor.id }));
  } finally { await f.db.close(); }
});

test("verified payment plus approved owner acceptance grants one annual plan and publishes only the claimed site", async () => {
  const f = await fixture();
  try {
    const { row, draft, token } = await f.prepared(), { order, data } = await f.paidOrder(token);
    for (const mutation of [{ amount: 1 }, { currency: "USD" }, { status: "pending" }, { metadata: { ...data.metadata, planId: "elite" } }, { customer: { email: "other@example.test" } }]) await assert.rejects(() => payments.recordVerifiedSale(f.q, { ...data, ...mutation }));
    assert.equal(Number((await f.q("SELECT count(*) n FROM website_plan_payments"))[0].n), 0);
    await payments.recordVerifiedSale(f.q, data); await payments.recordVerifiedSale(f.q, data);
    assert.equal(Number((await f.q("SELECT count(*) n FROM organizations"))[0].n), 0);
    await f.jobs.runSalesJobs(); assert.equal(f.notices.length, 1); await f.jobs.runSalesJobs(); assert.equal(f.notices.length, 1);
    const accepted = await claim.claimWebsite(f.q, { hash: f.notices[0].hash, revision: 0, subdomain: "cedar-clinic-site", siteId: randomUUID(), userId: randomUUID(), organizationId: randomUUID(), passwordHash: "test-only-hash" });
    const result = await payments.activateSaleForDraft(f.q, draft); assert.equal(result.activated, true);
    assert.equal((await payments.activateSaleForDraft(f.q, draft)).activated, false);
    const payment = (await f.q("SELECT * FROM website_plan_payments WHERE reference=$1", [order.reference]))[0];
    assert.equal(payment.organization_id, accepted.organizationId); assert.equal(Number(payment.amount_kobo), pricing.websitePlanQuote("growth", "yearly").amountKobo);
    const subscription = (await f.q("SELECT * FROM website_plan_subscriptions WHERE organization_id=$1", [accepted.organizationId]))[0];
    assert.equal(subscription.plan_id, "growth"); assert.equal(subscription.cancel_at_period_end, true);
    assert.equal((await f.q("SELECT published FROM business_websites WHERE id=$1", [accepted.siteId]))[0].published, true);
    assert.equal((await store.getLead(f.q, row.id)).stage, "converted");
    const converted = await store.getLead(f.q, row.id);
    assert.equal(converted.live_subdomain, "cedar-clinic-site"); assert.equal(converted.live_published, true);
    const report = await f.service.dashboard(f.actor.id); assert.equal(Number(report.payments.collected), Number(order.amount_kobo)); assert.equal(report.totals.converted, 1);
    assert.equal(await f.service.publicDemo(row.demo_public_id), null);
    // A real existing paid owner must neither be re-imported nor charged for
    // another workspace through this acquisition checkout.
    assert.equal((await store.importLeads(f.q, f.actor.id, [{ ...lead("91"), email: order.payer_email }], "Authorized fixture")).imported, 0);
    let second = await f.permitted(await f.add("92"));
    await store.queueDemos(f.q, f.actor.id, [second.id], false); await f.jobs.runSalesJobs(); second = await store.getLead(f.q, second.id);
    await f.service.approveOwner(f.actor.id, second.id, second.version, { name: "Confirmed Owner", email: order.payer_email, evidence: "Owner approved a second demonstration for review.", approved: true });
    second = await store.getLead(f.q, second.id);
    await assert.rejects(() => store.issueOrder(f.q, f.actor.id, second, "elite"), /already has a paid workspace/);
    assert.equal((await f.q("SELECT plan_id FROM website_plan_subscriptions WHERE organization_id=$1", [accepted.organizationId]))[0].plan_id, "growth");
  } finally { await f.db.close(); }
});

test("only untouched quotes can be closed and replaced; revoked operators cannot start checkout", async () => {
  const f = await fixture();
  try {
    const { row, token } = await f.prepared();
    f.provider.configured=false;
    await assert.rejects(()=>f.service.checkout(token,true),/setup is incomplete/);
    assert.equal((await f.q("SELECT status FROM sales_orders WHERE public_id=$1",[token]))[0].status,"issued");
    assert.equal((await f.actions.issueSalesPaymentAction(row.id,"growth")).ok,false);
    assert.equal(f.initCalls(),0); f.provider.configured=true;
    assert.equal((await f.actions.closeUnusedSalesOrderAction(row.id)).ok, true);
    await assert.rejects(() => f.service.checkout(token, true), /already been received|being confirmed/);
    const fresh = await store.issueOrder(f.q, f.actor.id, await store.getLead(f.q, row.id), "business");
    assert.notEqual(fresh, token); assert.equal(f.initCalls(), 0);
    await f.service.checkout(fresh, true);
    assert.equal((await f.actions.closeUnusedSalesOrderAction(row.id)).ok, false);
    await f.service.checkout(fresh, true); assert.equal(f.initCalls(), 1);
    await f.q("UPDATE admin_users SET disabled_at=now() WHERE id=$1", [f.actor.id]);
    await assert.rejects(() => f.service.checkout(fresh, true), /closed/);
  } finally { await f.db.close(); }
});

test("actual webhook boundary rejects unsigned or tampered sales payments before fulfilment", async () => {
  const policy = load("src/lib/invoicing/policy.ts");
  const paystack = load("src/lib/paystack.ts", { "server-only": {}, "@/lib/invoicing/policy": policy });
  const original = process.env.PAYSTACK_SECRET_KEY;
  process.env.PAYSTACK_SECRET_KEY = "sk_test_explicit_fixture_only";
  let calls = 0;
  const never = () => { throw Error("Unrelated payment handler must not run"); };
  const webhook = load("src/app/api/webhooks/paystack/route.ts", {
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) }, after: () => {} },
    "@/lib/paystack": paystack,
    "@/lib/sales/service": { handleSalesEvent: async (event, data) => { assert.equal(event, "charge.success"); assert.ok(data.reference.startsWith("jktl_sales_")); calls++; return true; } },
    "@/lib/company-finance/payments": { handleMerchantPaymentEvent: never },
    "@/lib/distribution/notifications": {}, "@/lib/distribution/finance": {},
    "@/lib/business-email/service": {}, "@/lib/custom/service": {}, "@/lib/domains/service": {},
    "@/lib/website-billing-webhooks": {}, "@/lib/db/organizations": {}, "@/lib/db/billing": {},
    "@/lib/invoicing/policy": policy, "@/lib/db/invoices": {}, "@/lib/ai/billing-fulfilment": {},
    "@/lib/invoice-finalize": {}, "@/lib/db/affiliates": {}, "@/lib/db/storage-overage": {}, "@/lib/billing": {},
  });
  try {
    const raw = JSON.stringify({ event: "charge.success", data: { reference: "jktl_sales_" + "a".repeat(32) } });
    const signature = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY).update(raw).digest("hex");
    const request = (body, sig) => new Request("https://example.test/api/webhooks/paystack", { method: "POST", body, headers: sig ? { "x-paystack-signature": sig } : {} });
    assert.equal((await webhook.POST(request(raw))).status, 401);
    assert.equal((await webhook.POST(request(raw + " ", signature))).status, 401);
    assert.equal(calls, 0);
    assert.equal((await webhook.POST(request(raw, signature))).status, 200); assert.equal(calls, 1);
  } finally { if (original === undefined) delete process.env.PAYSTACK_SECRET_KEY; else process.env.PAYSTACK_SECRET_KEY = original; }
});

test("ambiguous checkout is never blindly initialized twice, and refunds are idempotent", async () => {
  const f = await fixture();
  try {
    const { token } = await f.prepared(); f.provider.ambiguous = true;
    await assert.rejects(() => f.service.checkout(token, true)); await assert.rejects(() => f.service.checkout(token, true)); assert.equal(f.initCalls(), 1);
    const order = (await f.q("SELECT * FROM sales_orders WHERE public_id=$1", [token]))[0];
    const data = { status: "success", reference: order.reference, id: "987654", currency: "NGN", amount: Number(order.amount_kobo), paid_at: new Date().toISOString(), metadata: { type: "sales_plan", orderId: order.id, planId: order.plan_id }, customer: { email: order.payer_email } };
    await payments.recordVerifiedSale(f.q, data);
    const refund = { id: "76543", amount: 500000, currency: "NGN", transaction: { reference: order.reference } };
    await payments.recordSaleRisk(f.q, "refund.processed", refund); await payments.recordSaleRisk(f.q, "refund.processed", refund);
    const held = (await f.q("SELECT * FROM sales_orders WHERE id=$1", [order.id]))[0]; assert.equal(Number(held.refunded_kobo), 500000); assert.equal(held.risk_hold, true); assert.equal(held.activation_state, "manual_review");
    assert.equal(Number((await f.service.dashboard(f.actor.id)).payments.collected), Number(order.amount_kobo)-500000);
  } finally { await f.db.close(); }
});

test("Google discovery uses the published API, no caching, limited fields and no invented email", async () => {
  let request;
  const result = await discovery.searchPlaces({ country: "NG", state: "Lagos", city: "Lekki", industry: "Medical spas", businessName: "", website: "without" }, "test-only-key", async (url, options) => { request = { url, options }; return new Response(JSON.stringify({ places: [{ id: "place-fixture", displayName: { text: "Business fixture" }, formattedAddress: "Lagos", nationalPhoneNumber: "08000000000", googleMapsUri: "https://maps.google.com/fixture", attributions: [{ provider: "Fixture attribution", providerUri: "https://example.test" }] }] }), { headers: { "content-type": "application/json" } }); });
  assert.equal(request.url, "https://places.googleapis.com/v1/places:searchText"); assert.equal(request.options.method, "POST"); assert.equal(request.options.cache, "no-store"); assert.equal(request.options.headers["X-Goog-Api-Key"], "test-only-key"); assert.equal(JSON.parse(request.options.body).pageSize, 10); assert.equal(result.places[0].email, undefined); assert.equal(result.places[0].attributions[0].name, "Fixture attribution");
});

test("AI assistance cannot change contacts, prices, services or unverified claims; quota reservations are atomic", async () => {
  const doc = catalog.templateDraft("aurelia-med-spa", "A Clinic");
  const provider = { ok: true, content: JSON.stringify({ intro: doc.intro, aboutText: doc.aboutText }), toolCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, model: "fixture", latencyMs: 0, finishReason: "stop" };
  assert.ok(content.applyAssistedCopy(doc, provider));
  for (const data of [{ intro: "Guaranteed result from FDA-approved care", aboutText: doc.aboutText }, { intro: doc.intro, aboutText: doc.aboutText, phone: "+2341234567" }]) assert.equal(content.applyAssistedCopy(doc, { ...provider, content: JSON.stringify(data) }), null);
  const f = await fixture();
  try { const calls = await Promise.all(Array.from({ length: 55 }, () => store.reserveAiCall(f.q))); assert.equal(calls.filter(Boolean).length, 50); } finally { await f.db.close(); }
});
