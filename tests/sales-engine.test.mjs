import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID, createHash, createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { load } from "./fixtures/lifecycle-db.mjs";
import * as catalog from "../src/lib/website-templates.ts";
import * as pricing from "../src/lib/website-pricing.ts";
import * as subdomain from "../src/lib/subdomain.ts";
const allocation = load("src/lib/subdomain-allocation.ts", { "server-only": {}, "@/lib/subdomain": subdomain });
const address = load("src/lib/websites/model.ts", { "@/lib/subdomain": subdomain });
const model = load("src/lib/sales/model.ts", { "@/lib/website-templates": catalog, "@/lib/website-pricing": pricing });
const authority = load("src/lib/sales/authority.ts");
const adminPermissions = load("src/lib/admin-permissions.ts");
const store = load("src/lib/sales/store.ts", { "./model": model, "./authority": authority, "@/lib/website-pricing": pricing });
const outreach = load("src/lib/sales/outreach.ts", { "./model": model, "./store": store, "./authority": authority });
const payments = load("src/lib/sales/payments.ts", { "./model": model, "@/lib/billing": load("src/lib/billing.ts") });
const draftModel = load("src/lib/client-websites/model.ts", { "@/lib/website-templates": catalog, "@/lib/subdomain": subdomain });
const draftStore = load("src/lib/client-websites/store.ts", { "./model": draftModel, "@/lib/website-templates": catalog });
const claim = load("src/lib/client-websites/claim.ts", { "./model": draftModel, "@/lib/subdomain": subdomain, "@/lib/subdomain-allocation": allocation });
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
  const availability = { SALES_ENGINE_ENABLED: true }; // Exercise retained payment/workflow compatibility explicitly.
  let allowed = true, initCalls = 0, currentActor = actor;
  const notices = [], provider = { configured: true, ambiguous: false, result: null }, invalidations = [], usage = [], afterJobs = [];
  const ai = { enabled: false, result: null, calls: 0, requests: [], before: null };
  const aiTransport = { isDeepSeekConfigured: () => ai.enabled, chatComplete: async input => {
    ai.calls++; ai.requests.push(input); if (ai.before) await ai.before();
    const data = JSON.parse(input.messages.at(-1).content);
    return data.text ? { ok:true,content:JSON.stringify({text:data.text}),toolCalls:[],usage:{inputTokens:20,cachedInputTokens:0,outputTokens:20},model:'explicit-test-fixture',latencyMs:0,finishReason:'stop' } : ai.result || { ok:false,error:'Explicit fixture provider failure',retryable:true };
  } };
  const service = load("src/lib/sales/service.ts", {
    "./availability": availability,
    "server-only": {}, "@/lib/db/client": { getSql: () => ({ query: q }) },
    "@/lib/admin-session": { requireAdminCapability: async cap => { const row=(await q("SELECT id,name,role,permission_overrides FROM admin_users WHERE id=$1 AND disabled_at IS NULL AND staff_revoked_at IS NULL",[currentActor.id]))[0]; if (!allowed || !row || !adminPermissions.can(row.role,cap,row.permission_overrides || {})) throw Error("Unauthorized"); return {...row,permissions:row.permission_overrides || {}}; } },
    "@/lib/security/auth-rate-limit": { authRateLimit: async () => {} },
    "@/lib/client-websites/store": draftStore, "@/lib/websites/model": address,
    "@/lib/template-selection": { templateBusinessType: () => "aesthetics" }, "@/lib/website-templates": catalog,
    "@/lib/paystack": { isPaystackConfigured: () => provider.configured, initializeDomainPayment: async input => { initCalls++; provider.input = input; if (provider.ambiguous) throw Error("timeout after provider accepted"); return { reference: input.reference, authorizationUrl: "https://checkout.paystack.com/test-fixture", accessCode: "fixture" }; }, verifyTransaction: async () => { if (!provider.result) throw Error("Payment not confirmed"); return provider.result; } },
    "./model": model, "./store": store, "./payments": payments, "./outreach": outreach, "./authority": authority, "@/lib/admin-permissions": adminPermissions, "next/cache": { revalidatePath: path => invalidations.push(path) },
  });
  const jobs = load("src/lib/sales/jobs.ts", {
    "./availability": availability,
    "server-only": {}, "node:crypto": { randomUUID },
    "@/lib/deepseek": aiTransport,
    "@/lib/ai/pricing": { aiUsageCostKobo: () => 0 },
    "@/lib/client-websites/service": { sendInvitationForOwner: async (owner, id, revision) => { const hash = createHash("sha256").update(id).digest("hex"); await draftStore.prepareInvitation(q, owner, id, revision, hash); await draftStore.invitationDelivery(q, owner, id, hash, "ACCEPTED"); notices.push({ id, hash }); } },
    "./store": store, "./model": model, "./service": service, "./content": content, "./authority": authority,
  });
  const actions = load("src/lib/actions/sales-actions.ts", {
    "next/cache": { revalidatePath: path => invalidations.push(path) }, "next/server": { after: fn => afterJobs.push(fn) },
    "@/lib/deepseek": aiTransport, "@/lib/ai/pricing": { aiUsageCostKobo: () => 0 },
    "@/lib/sales/service": service, "@/lib/sales/store": store, "@/lib/sales/model": model,
    "@/lib/sales/discovery": discovery, "@/lib/sales/jobs": jobs, "@/lib/sales/outreach": outreach, "@/lib/sales/authority": authority, "@/lib/admin-permissions": adminPermissions,
  });
  async function add(suffix = "") { await store.importLeads(q, actor.id, [lead(suffix)], "Business supplied details with permission"); const row = (await store.listLeads(q, { search: "Cedar Clinic " + suffix })).rows[0]; return row ? store.getLead(q,row.id) : undefined; }
  async function permitted(row) { await store.updateLead(q, actor.id, row.id, row.version, { identity: { businessName: row.business_name, category: row.category, country: row.country, city: row.city, state: row.state, phone: row.phone, email: row.email, address: row.address, website: row.website, templateId: row.template_id }, requirements: { appointments: true, payments: true, active: true }, consent: "granted", evidence: "Owner authorized WhatsApp contact on the recorded call.", contactVerified: true, notes: "Discussed a website\nNext step: content review", stage: "qualified", assignedTo: row.assigned_to || "" }); return store.getLead(q, row.id); }
  async function contacted(row, reviewer=actor.id, founder=actor.id) {
    row=await store.getLead(q,row.id);
    if(!row.prepared_message) await outreach.savePreparedMessage(q,row.prepared_by || actor.id,row.id,row.version,"A personalized message for "+row.business_name,"introduction");
    row=await store.getLead(q,row.id); await outreach.submitReview(q,row.prepared_by || actor.id,row.id,row.version);
    row=await store.getLead(q,row.id); await outreach.reviewLead(q,reviewer,row.id,row.version,"approve",founder,"Reviewed the demo and message.");
    row=await store.getLead(q,row.id); const attempt=await outreach.claimOutreach(q,founder,row.id,row.version);
    await outreach.openOutreachTool(q,founder,row.id,attempt,"copy"); await outreach.completeOutreach(q,founder,row.id,attempt);
    return store.getLead(q,row.id);
  }
  async function prepared(suffix = "") {
    let row = await permitted(await add(suffix)); await store.queueDemos(q, actor.id, [row.id], false); await jobs.runSalesJobs(); row = await contacted(row);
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
  return { db, q, actor, support, service, jobs, actions, availability, notices, provider, invalidations, usage, ai, afterJobs, add, permitted, contacted, prepared, paidOrder, as: value => { currentActor = value; }, initCalls: () => initCalls, deny: () => { allowed = false; } };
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

test("disabled sales blocks new actions and demo jobs while existing checkout, payment checks, invitations and paid activation continue", async () => {
  assert.equal(load('src/lib/sales/availability.ts').SALES_ENGINE_ENABLED,false);
  const f=await fixture();
  try {
    const {row,draft,token}=await f.prepared('801');
    const pending=await f.permitted(await f.add('802'));
    await store.queueDemos(f.q,f.actor.id,[pending.id],true);
    f.availability.SALES_ENGINE_ENABLED=false;
    await assert.rejects(()=>f.service.operator('generate-demo'),/disabled/);
    const blocked=await f.actions.importSalesLeadsAction([lead('803')],'Authorized fixture',true);
    assert.equal(blocked.ok,false);assert.match(blocked.error,/Client websites/);
    const {order,data}=await f.paidOrder(token); // Existing customer checkout remains available.
    f.provider.result=data;
    assert.equal((await f.actions.reconcileSalesPaymentAction(row.id)).ok,true);
    const visible=await draftStore.existingDraftPayment(f.q,f.actor.id,draft);
    assert.equal(visible.status,'paid');assert.equal(visible.public_id,token);
    assert.equal(await draftStore.existingDraftPayment(f.q,f.support,draft),null);
    const otherOwner=randomUUID();
    await f.q(`INSERT INTO admin_users(id,name,email,password_hash,role) VALUES($1,'Other owner','other-owner@example.test','test','owner')`,[otherOwner]);
    assert.equal(await draftStore.existingDraftPayment(f.q,otherOwner,draft),null);
    await f.jobs.runSalesJobs();assert.equal(f.notices.length,1);
    assert.deepEqual((await f.q(`SELECT status,attempts FROM sales_jobs WHERE prospect_id=$1 AND kind='demo'`,[pending.id]))[0],{status:'pending',attempts:0});
    assert.equal(f.ai.calls,0);
    const accepted=await claim.claimWebsite(f.q,{hash:f.notices[0].hash,revision:0,subdomain:'retained-paid-client',siteId:randomUUID(),userId:randomUUID(),organizationId:randomUUID(),passwordHash:'test-only-hash'});
    await f.jobs.runSalesOrderJobs(order.reference);
    assert.equal((await f.q('SELECT published FROM business_websites WHERE id=$1',[accepted.siteId]))[0].published,true);
    assert.equal((await f.q('SELECT activation_state FROM sales_orders WHERE id=$1',[order.id]))[0].activation_state,'active');
    await f.jobs.runSalesOrderJobs(order.reference);assert.equal(f.notices.length,1);
    assert.equal(f.initCalls(),1,'Existing payment verification must never initialize a second charge');
  } finally { await f.db.close(); }
});

async function teamMember(f, role, permissions = {}) {
  const id = randomUUID();
  await f.q(`INSERT INTO admin_users(id,name,email,password_hash,role,permission_overrides) VALUES($1,$2,$3,'fixture-only',$4,$5::jsonb)`, [id, role, id + '@example.test', role, JSON.stringify(permissions)]);
  return { id, role, permissions };
}
async function readyForOutreach(f, suffix = '81', consent = 'granted', kind = 'introduction') {
  let row = await f.permitted(await f.add(suffix));
  if (consent !== 'granted') await f.q(`UPDATE sales_leads SET consent=$2 WHERE prospect_id=$1`, [row.id, consent]);
  await store.queueDemos(f.q, f.actor.id, [row.id], false); await f.jobs.runSalesJobs();
  row = await store.getLead(f.q, row.id);
  await outreach.savePreparedMessage(f.q, f.actor.id, row.id, row.version, 'Reviewed message for ' + row.business_name, kind);
  row = await store.getLead(f.q, row.id); await outreach.submitReview(f.q, f.actor.id, row.id, row.version);
  row = await store.getLead(f.q, row.id); await outreach.reviewLead(f.q, f.actor.id, row.id, row.version, 'approve', f.actor.id, 'Reviewed business facts and links.');
  return store.getLead(f.q, row.id);
}

test('Sales preparation and review permissions match SQL, preserve analyst read-only and respect revocation', async () => {
  const f = await fixture();
  try {
    await f.db.exec(readFileSync(new URL('../migrations/084_founder_outreach.sql', import.meta.url), 'utf8'));
    for (const role of ['owner','executive_associate','growth_gaming_lead','support','affiliate_manager','writer','editor','analyst']) {
      for (const permissions of [{}, {prepare_sales_leads:true,growth_leads:false}, {prepare_sales_leads:false,growth_leads:true}]) {
        const member = await teamMember(f, role, permissions);
        const sql = (await f.q(`SELECT ${authority.activePreparer('$1')} prepare,${authority.activeReviewer('$1')} review`, [member.id]))[0];
        assert.equal(sql.prepare, adminPermissions.can(role, 'prepare_sales_leads', permissions), role);
        assert.equal(sql.review, adminPermissions.can(role, 'review_sales_leads', permissions), role);
        if (role !== 'owner') assert.equal(adminPermissions.can(role, 'run_lead_engine', {run_lead_engine:true,...permissions}), false);
        await f.q('UPDATE admin_users SET staff_revoked_at=now() WHERE id=$1', [member.id]);
        assert.equal((await f.q(`SELECT ${authority.activePreparer('$1')} allowed`, [member.id]))[0].allowed, false);
      }
    }
  } finally { await f.db.close(); }
});

test('team prepares, Executive Associate approves, Founder contacts and verified payment activates the same team-created website', async () => {
  const f = await fixture();
  try {
    const preparer = await teamMember(f, 'growth_gaming_lead'), reviewer = await teamMember(f, 'executive_associate');
    f.as(preparer);
    const added = await f.actions.importSalesLeadsAction([lead('72')], 'Business provided these details with permission', true);
    assert.equal(added.ok, true); let row = await store.getLead(f.q, added.ids[0]);
    assert.equal(row.prepared_by, preparer.id); assert.equal(row.assigned_to, null);
    const generated = await f.actions.generateSalesDemoAction(row.id, false, {version:row.version,changes:{identity:lead('72'),requirements:{payments:true},consent:'granted',evidence:'Owner consented to WhatsApp outreach on the recorded call.',contactVerified:true,notes:'Prepare a relevant demonstration',stage:'qualified',assignedTo:''}});
    assert.equal(generated.ok, true); assert.ok(generated.url); assert.ok(await f.service.publicDemo((await store.getLead(f.q,row.id)).demo_public_id));
    assert.equal((await f.actions.prepareSalesMessageAction(row.id, 'demonstration', false)).ok, true);
    row = await store.getLead(f.q, row.id);
    assert.equal((await f.actions.submitSalesReviewAction(row.id,row.version)).ok, true);
    assert.equal((await f.actions.reviewSalesOutreachAction(row.id,row.version,'approve',f.actor.id,'Not authorized')).ok, false);
    assert.equal((await f.actions.claimSalesOutreachAction(row.id,row.version)).ok, false);
    assert.equal((await f.actions.approveSalesOwnerAction(row.id,row.version,{name:'Owner',email:'owner@example.test',evidence:'Not authorized to close',approved:true})).ok, false);
    assert.equal((await f.actions.issueSalesPaymentAction(row.id,'growth')).ok, false);
    assert.equal((await f.actions.processSalesJobsAction(3)).ok, false, 'preparer cannot run paid-owner jobs');
    f.as(reviewer); row = await store.getLead(f.q,row.id);
    const report = await f.service.dashboard(reviewer.id); assert.deepEqual(report.payments, {}); assert.deepEqual(report.costs, []);
    assert.equal((await f.actions.reviewSalesOutreachAction(row.id,row.version,'approve',f.actor.id,'Reviewed the demonstration, message, plan and consent.')).ok,true);
    row=await store.getLead(f.q,row.id); assert.equal(row.outreach_status,'ready'); assert.equal(row.reviewed_by,reviewer.id); assert.equal(row.prepared_by,preparer.id);
    assert.equal((await f.actions.claimSalesOutreachAction(row.id,row.version)).ok,false, 'reviewer cannot contact');
    f.as(f.actor);
    const reserved=await f.actions.claimSalesOutreachAction(row.id,row.version); assert.equal(reserved.ok,true);
    const tool=await f.actions.openSalesOutreachToolAction(row.id,reserved.attemptId,'whatsapp'); assert.equal(tool.ok,true); assert.match(tool.url,/^https:\/\/wa\.me\//);
    assert.equal((await f.actions.finishSalesOutreachAction(row.id,reserved.attemptId,true,'')).ok,true);
    row=await store.getLead(f.q,row.id);
    assert.equal((await f.actions.approveSalesOwnerAction(row.id,row.version,{name:'Authorized Owner',email:'private-team-sale@example.test',evidence:'Business owner approved the content and authorized this account.',approved:true})).ok,true);
    row=await store.getLead(f.q,row.id); const token=await store.issueOrder(f.q,f.actor.id,row,'growth');
    const {order,data}=await f.paidOrder(token); await f.service.handleSalesEvent('charge.success',data); await f.jobs.runSalesOrderJobs(order.reference);
    assert.equal(f.notices.length,1,'team-created lead uses Founder-owned handover authorization');
    await claim.claimWebsite(f.q,{hash:f.notices[0].hash,revision:0,subdomain:'team-prepared-sale',siteId:randomUUID(),userId:randomUUID(),organizationId:randomUUID(),passwordHash:'explicit-fixture-hash'});
    await f.jobs.runSalesOrderJobs(order.reference);
    row=await store.getLead(f.q,row.id); assert.equal(row.outreach_status,'converted'); assert.equal(row.live_published,true);
    const safe=await f.service.detail(row.id,reviewer.id); assert.equal(safe.lead.owner_email,''); assert.equal(safe.lead.order_reference,null); assert.equal(safe.lead.amount_kobo,null);
  } finally { await f.db.close(); }
});

test('preparers cannot read or mutate other preparers leads, and revoked access stops pending demonstrations', async () => {
  const f=await fixture();
  try {
    const a=await teamMember(f,'support',{prepare_sales_leads:true}), b=await teamMember(f,'growth_gaming_lead'); f.as(a);
    const added=await f.actions.importSalesLeadsAction([lead('73')],'Authorized business source',true); assert.equal(added.ok,true); const id=added.ids[0];
    f.as(b); assert.equal((await store.listLeads(f.q,{actor:b.id})).rows.length,0);
    await assert.rejects(()=>f.service.detail(id,b.id));
    assert.equal((await f.actions.generateSalesDemoAction(id,false)).ok,false);
    assert.equal((await f.actions.prepareSalesMessageAction(id,'introduction',false)).ok,false);
    assert.equal((await f.actions.queueSalesDemosAction([id],false)).queued,0);
    f.as(a); assert.equal((await f.actions.queueSalesDemosAction([id],false)).queued,1);
    await f.q(`UPDATE admin_users SET permission_overrides='{}'::jsonb WHERE id=$1`,[a.id]);
    assert.equal((await f.actions.generateSalesDemoAction(id,false)).ok,false);
    await f.jobs.runSalesJobs(); assert.equal((await store.getLead(f.q,id)).demo_public_id,null);
    await assert.rejects(()=>f.service.dashboard(a.id));
  } finally { await f.db.close(); }
});

test('submitted content locks preparation; stale reviews and non-Founder assignment fail, and edits require another approval', async () => {
  const f=await fixture();
  try {
    const reviewer=await teamMember(f,'executive_associate'); let row=await f.permitted(await f.add('74'));
    await assert.rejects(()=>outreach.submitReview(f.q,f.actor.id,row.id,row.version));
    await store.queueDemos(f.q,f.actor.id,[row.id],false); await f.jobs.runSalesJobs(); row=await store.getLead(f.q,row.id);
    await outreach.savePreparedMessage(f.q,f.actor.id,row.id,row.version,'Draft for a checked business.','introduction','high'); row=await store.getLead(f.q,row.id);
    await outreach.submitReview(f.q,f.actor.id,row.id,row.version); const oldVersion=row.version; row=await store.getLead(f.q,row.id);
    await assert.rejects(()=>outreach.savePreparedMessage(f.q,f.actor.id,row.id,row.version,'Changing a submitted message.','introduction'));
    await assert.rejects(()=>outreach.reviewLead(f.q,reviewer.id,row.id,oldVersion,'approve',f.actor.id,''));
    await assert.rejects(()=>outreach.reviewLead(f.q,reviewer.id,row.id,row.version,'approve',reviewer.id,''));
    await outreach.reviewLead(f.q,reviewer.id,row.id,row.version,'approve',f.actor.id,'Ready'); row=await store.getLead(f.q,row.id);
    const approvedRevision=row.reviewed_content_version;
    await outreach.reviewLead(f.q,reviewer.id,row.id,row.version,'return','','Prepare a more relevant message.'); row=await store.getLead(f.q,row.id);
    assert.equal(row.reviewed_at,null); assert.ok(row.content_version>approvedRevision);
    await assert.rejects(()=>outreach.claimOutreach(f.q,f.actor.id,row.id,row.version));
    await outreach.savePreparedMessage(f.q,f.actor.id,row.id,row.version,'New draft after review.','introduction'); row=await store.getLead(f.q,row.id);
    await outreach.submitReview(f.q,f.actor.id,row.id,row.version); row=await store.getLead(f.q,row.id);
    await outreach.reviewLead(f.q,reviewer.id,row.id,row.version,'approve',f.actor.id,'Checked new version'); row=await store.getLead(f.q,row.id);
    assert.equal(row.reviewed_content_version,row.content_version);
  } finally { await f.db.close(); }
});

test('competing contact reservations and repeat confirmations produce one outreach event; ambiguous opened attempts never expire into a retry', async () => {
  const f=await fixture();
  try {
    let row=await readyForOutreach(f,'75'); const other=await teamMember(f,'owner');
    await assert.rejects(()=>outreach.claimOutreach(f.q,other.id,row.id,row.version));
    const result=await Promise.allSettled([outreach.claimOutreach(f.q,f.actor.id,row.id,row.version),outreach.claimOutreach(f.q,f.actor.id,row.id,row.version)]);
    assert.equal(result.filter(r=>r.status==='fulfilled').length,1); const attempt=result.find(r=>r.status==='fulfilled').value;
    await assert.rejects(()=>outreach.openOutreachTool(f.q,other.id,row.id,attempt,'copy'));
    await outreach.openOutreachTool(f.q,f.actor.id,row.id,attempt,'copy');
    await f.q(`UPDATE sales_outreach_attempts SET reserved_until=now()-interval '1 day' WHERE id=$1`,[attempt]); row=await store.getLead(f.q,row.id);
    await assert.rejects(()=>outreach.claimOutreach(f.q,f.actor.id,row.id,row.version));
    await assert.rejects(()=>outreach.reviewLead(f.q,f.actor.id,row.id,row.version,'return','','Do not retry an unresolved contact.'));
    await outreach.completeOutreach(f.q,f.actor.id,row.id,attempt); await outreach.completeOutreach(f.q,f.actor.id,row.id,attempt);
    assert.equal(Number((await f.q(`SELECT count(*) n FROM sales_events WHERE prospect_id=$1 AND kind='CONTACT_RECORDED'`,[row.id]))[0].n),1);
    row=await store.getLead(f.q,row.id); assert.equal(row.outreach_status,'contacted');
    await assert.rejects(()=>outreach.claimOutreach(f.q,f.actor.id,row.id,row.version));
    assert.equal((await f.actions.recordSalesContactAction(row.id,'introduction','Bypass without reservation')).ok,false);
  } finally { await f.db.close(); }
});

test('WhatsApp requires explicit consent; unknown permission, country blocks and opt-outs remain effective after review', async () => {
  const f=await fixture();
  try {
    await f.q(`UPDATE outreach_country_rules SET rule='permitted' WHERE country_code='NG'`);
    let row=await readyForOutreach(f,'76','permission_only','permission'); const attempt=await outreach.claimOutreach(f.q,f.actor.id,row.id,row.version);
    await assert.rejects(()=>outreach.openOutreachTool(f.q,f.actor.id,row.id,attempt,'whatsapp'));
    assert.match((await outreach.openOutreachTool(f.q,f.actor.id,row.id,attempt,'call')).url,/^tel:\+234/);
    await f.q(`UPDATE outreach_country_rules SET rule='blocked' WHERE country_code='NG'`);
    await assert.rejects(()=>outreach.openOutreachTool(f.q,f.actor.id,row.id,attempt,'copy'));
    await assert.rejects(()=>outreach.completeOutreach(f.q,f.actor.id,row.id,attempt));
    await f.q(`UPDATE outreach_country_rules SET rule='permitted' WHERE country_code='NG'`);
    await outreach.recordOptOut(f.q,f.actor.id,row.id,'Business asked to stop contact today during our conversation.');
    await assert.rejects(()=>outreach.openOutreachTool(f.q,f.actor.id,row.id,attempt,'copy'));
    row=await store.getLead(f.q,row.id); assert.equal(row.outreach_status,'declined'); assert.equal(row.next_followup_at,null);
    let unknown=await readyForOutreach(f,'77','unknown');
    await assert.rejects(()=>outreach.claimOutreach(f.q,f.actor.id,unknown.id,unknown.version));
    const reviewer=await teamMember(f,'executive_associate');
    f.as(reviewer); assert.equal((await f.actions.openSalesOutreachToolAction(row.id,attempt,'call')).ok,false);
    assert.equal((await f.actions.updateSalesConversationAction(unknown.id,unknown.version,{notes:'Not permitted',followUp:'',status:'converted'})).ok,false);
  } finally { await f.db.close(); }
});

test('Founder follow-ups retain conversation notes and WAT dates but require a new reviewed message revision', async () => {
  const f=await fixture();
  try {
    let row=await readyForOutreach(f,'78'); const attempt=await outreach.claimOutreach(f.q,f.actor.id,row.id,row.version);
    await outreach.openOutreachTool(f.q,f.actor.id,row.id,attempt,'copy'); await outreach.completeOutreach(f.q,f.actor.id,row.id,attempt); row=await store.getLead(f.q,row.id);
    const followUp=new Date(Date.now()+7*86400000).toISOString();
    await outreach.updateConversation(f.q,f.actor.id,row.id,row.version,{notes:'Owner asked for next-week follow-up.',followUp,status:'interested'});
    row=await store.getLead(f.q,row.id); assert.equal(row.outreach_status,'interested'); assert.match(row.notes,/next-week/); assert.equal(new Date(row.next_followup_at).toISOString(),followUp);
    await assert.rejects(()=>outreach.updateConversation(f.q,f.actor.id,row.id,row.version,{notes:'No fake conversion',followUp,status:'converted'}));
    await assert.rejects(()=>outreach.updateConversation(f.q,f.actor.id,row.id,row.version,{notes:'No order exists',followUp,status:'payment_pending'}));
    const reviewer=await teamMember(f,'executive_associate');
    await outreach.reviewLead(f.q,reviewer.id,row.id,row.version,'return','','Prepare the agreed follow-up message.'); row=await store.getLead(f.q,row.id);
    await outreach.savePreparedMessage(f.q,f.actor.id,row.id,row.version,'The follow-up requested by '+row.business_name,'first_followup'); row=await store.getLead(f.q,row.id);
    await outreach.submitReview(f.q,f.actor.id,row.id,row.version); row=await store.getLead(f.q,row.id);
    await outreach.reviewLead(f.q,reviewer.id,row.id,row.version,'approve',f.actor.id,'Approved requested follow-up'); row=await store.getLead(f.q,row.id);
    const second=await outreach.claimOutreach(f.q,f.actor.id,row.id,row.version); assert.notEqual(second,attempt);
    assert.equal(Number((await f.q(`SELECT count(*) n FROM sales_outreach_attempts WHERE prospect_id=$1`,[row.id]))[0].n),2);
  } finally { await f.db.close(); }
});

test('different imported businesses sharing a phone cannot receive duplicate outreach; a failed claim leaves no partial contact locks', async () => {
  const f=await fixture();
  try {
    const first=await readyForOutreach(f,'79'), second=await readyForOutreach(f,'80');
    // Simulate a historical duplicate that predates the new import guard.
    await f.q('UPDATE prospects SET phone=$2 WHERE id=$1',[second.id,first.phone]);
    const attempt=await outreach.claimOutreach(f.q,f.actor.id,first.id,first.version);
    const count=Number((await f.q('SELECT count(*) n FROM sales_outreach_contact_keys'))[0].n);
    await assert.rejects(()=>outreach.claimOutreach(f.q,f.actor.id,second.id,second.version));
    assert.equal(Number((await f.q('SELECT count(*) n FROM sales_outreach_contact_keys'))[0].n),count);
    await outreach.releaseOutreach(f.q,f.actor.id,first.id,attempt,'Confirmed no message or call was made during this reservation.');
    assert.equal(Number((await f.q('SELECT count(*) n FROM sales_outreach_contact_keys'))[0].n),0);
    const refreshed=await store.getLead(f.q,second.id);
    assert.ok(await outreach.claimOutreach(f.q,f.actor.id,second.id,refreshed.version));
  } finally { await f.db.close(); }
});

test("core sale works without Google: manual add, selected template, AI demo, private link, authorized message, payment and owner activation", async () => {
  const f = await fixture();
  try {
    const added = await f.actions.importSalesLeadsAction([lead("41")], "Business supplied its details and authorized a demonstration.", true);
    assert.equal(added.ok,true); assert.equal(added.ids.length,1);
    let row = await store.getLead(f.q,added.ids[0]); f.ai.enabled=true; f.ai.result=aiFixture(row.business_name);
    const templateId=catalog.websiteTemplates.find(template=>template.sourceId&&template.kind!=="blank").id;
    assert.ok(model.templateOptions().some(template=>template.id===templateId));
    const generated = await f.actions.generateSalesDemoAction(row.id,true,{version:row.version,changes:{identity:{...lead("41"),templateId},requirements:{appointments:true,payments:true},consent:"granted",evidence:"Owner expressly authorized WhatsApp contact and the demonstration.",contactVerified:true,notes:"Discussed a website\nOwner will review the copy.",stage:"qualified",assignedTo:row.assigned_to || ""}});
    assert.equal(generated.ok,true); assert.equal(generated.state,"ready"); assert.equal(generated.mode,"ai_assisted"); assert.equal(f.ai.calls,1);
    row=await store.getLead(f.q,row.id); assert.equal(row.template_id,templateId);
    const demo=await f.service.publicDemo(row.demo_public_id), fixtureCopy=JSON.parse(f.ai.result.content);
    assert.equal(demo.document.headline,fixtureCopy.headline); assert.equal(demo.document.seoTitle,fixtureCopy.seoTitle);
    assert.equal(demo.document.brandName,row.business_name); assert.equal(demo.document.demoContent,true);
    assert.deepEqual(demo.document.offerings,model.buildDemo(row).offerings);
    assert.ok(!JSON.stringify(f.ai.requests).includes("public41@example.test"));
    const repeated=await f.actions.generateSalesDemoAction(row.id,true); assert.equal(repeated.url,generated.url); assert.equal(f.ai.calls,1);
    const draftMessage=await f.actions.prepareSalesMessageAction(row.id,"demonstration");
    assert.equal(draftMessage.ok,true); assert.equal(draftMessage.canContact,false); assert.ok(draftMessage.text.includes(generated.url)); assert.ok(draftMessage.text.includes(row.business_name));
    assert.equal((await f.actions.recordSalesContactAction(row.id,"demonstration",draftMessage.text)).ok,false);
    await f.contacted(row);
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

for (const useAi of [false, true]) test(`changing a saved ${useAi ? 'AI-reviewed' : 'template'} demonstration regenerates the selected template and private preview`, async () => {
  const f = await fixture();
  try {
    let row = await f.permitted(await f.add(useAi ? '84' : '83'));
    f.ai.enabled = useAi; f.ai.result = aiFixture(row.business_name);
    assert.equal((await f.actions.generateSalesDemoAction(row.id, useAi)).ok, true);
    row = await store.getLead(f.q, row.id);
    const oldToken = row.demo_public_id;
    if (useAi) {
      await outreach.savePreparedMessage(f.q, f.actor.id, row.id, row.version, 'Reviewed website demonstration.', 'demonstration');
      row = await store.getLead(f.q, row.id); await outreach.submitReview(f.q, f.actor.id, row.id, row.version);
      row = await store.getLead(f.q, row.id); await outreach.reviewLead(f.q, f.actor.id, row.id, row.version, 'approve', f.actor.id, 'Checked the first demonstration.');
      row = await store.getLead(f.q, row.id);
      assert.equal((await f.actions.generateSalesDemoAction(row.id, true)).ok, false, 'approved outreach remains locked');
      await outreach.reviewLead(f.q, f.actor.id, row.id, row.version, 'return', '', 'Try another template before contacting the business.');
      row = await store.getLead(f.q, row.id);
    }
    const changes = {identity:{...lead(useAi ? '84' : '83'),templateId:'verve-aesthetics'},requirements:row.requirements,consent:row.consent,evidence:row.consent_evidence,contactVerified:row.contact_verified,notes:row.notes,stage:row.stage,assignedTo:row.assigned_to || ''};
    assert.equal((await f.actions.saveSalesLeadAction(row.id, row.version, changes)).ok, true);
    row = await store.getLead(f.q, row.id);
    assert.equal(row.demo_public_id, null); assert.equal(await f.service.publicDemo(oldToken), null);
    assert.equal(row.reviewed_at, null); assert.equal(row.prepared_message, '');
    const result = await f.actions.generateSalesDemoAction(row.id, useAi, {version:row.version,changes:{...changes,stage:row.stage}});
    assert.equal(result.ok, true, result.error); assert.equal(result.state, 'ready');
    row = await store.getLead(f.q, row.id);
    assert.equal(row.template_id, 'verve-aesthetics'); assert.notEqual(row.demo_public_id, oldToken);
    assert.equal(row.stage, 'demo_generated'); assert.equal(row.outreach_status, 'preparing'); assert.equal(row.reviewed_at, null);
    const preview = await f.service.publicDemo(row.demo_public_id);
    assert.equal(preview.templateId, 'verve-aesthetics');
    if (!useAi) assert.deepEqual(preview.document, model.buildDemo(row));
    else assert.equal(row.generation_mode, 'ai_assisted');
    assert.ok(f.invalidations.includes('/admin/prospects')); assert.ok(f.invalidations.includes('/admin/prospects/outreach'));
    assert.equal(Number((await f.q('SELECT count(*) n FROM sales_demos WHERE prospect_id=$1', [row.id]))[0].n), 1);
  } finally { await f.db.close(); }
});

test('a previously invalidated demo recovers when its stored stage still says demo_generated', async () => {
  const f = await fixture();
  try {
    let row = await f.permitted(await f.add('85'));
    await f.actions.generateSalesDemoAction(row.id, false);
    await f.q('DELETE FROM sales_demos WHERE prospect_id=$1', [row.id]);
    row = await store.getLead(f.q, row.id);
    assert.equal(row.stage, 'demo_generated'); assert.equal(row.demo_public_id, null);
    const result = await f.actions.generateSalesDemoAction(row.id, false, {version:row.version,changes:{identity:lead('85'),requirements:row.requirements,consent:row.consent,evidence:row.consent_evidence,contactVerified:row.contact_verified,notes:row.notes,stage:row.stage,assignedTo:row.assigned_to || ''}});
    assert.equal(result.ok, true, result.error); assert.equal(result.state, 'ready');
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
    await f.contacted(row);
    row = await store.getLead(f.q, row.id); assert.ok(row.next_followup_at);
    const previous = row.version;
    await outreach.recordOptOut(f.q, f.actor.id, row.id, "Owner asked us to stop all further contact today.");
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
    await store.queueDemos(f.q, f.actor.id, [second.id], false); await f.jobs.runSalesJobs(); second = await f.contacted(second);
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
