import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { load } from "./fixtures/lifecycle-db.mjs";

const org = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const user = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const additional = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const foreign = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const migration = (name) => readFileSync(new URL("../migrations/" + name, import.meta.url), "utf8");

async function fixture() {
  const db = new PGlite();
  const q = async (sql, params = []) => (await db.query(sql, params)).rows;
  await db.exec(`
   CREATE TABLE organizations(id uuid PRIMARY KEY,name text,slug text);
   INSERT INTO organizations VALUES('${org}','Our business','our-business'),('${other}','Other business','other-business');
   CREATE TABLE users(id uuid PRIMARY KEY,email text);
   INSERT INTO users VALUES('${user}','owner@example.test');
   CREATE TABLE organization_members(id uuid DEFAULT gen_random_uuid(),organization_id uuid,user_id uuid,role text,active boolean,email text,created_at timestamptz DEFAULT now());
   INSERT INTO organization_members(organization_id,user_id,role,active,email) VALUES('${org}','${user}','owner',true,'owner@example.test');
   CREATE TABLE business_profiles(id uuid DEFAULT gen_random_uuid(),organization_id uuid UNIQUE REFERENCES organizations(id),display_name text,subdomain text UNIQUE,published boolean DEFAULT true,website_template_id text DEFAULT 'law-firm',website_document jsonb DEFAULT '{"content":"keep website"}',website_revision integer DEFAULT 0,custom_domain text DEFAULT '',custom_domain_verified boolean DEFAULT false,email text DEFAULT 'shared@example.test',logo_url text DEFAULT 'https://images.example.test/shared.jpg');
   INSERT INTO business_profiles(organization_id,display_name,subdomain,custom_domain,custom_domain_verified) VALUES('${org}','Our primary','our-primary','our.example.test',true),('${other}','Other primary','other-primary','',false);
   CREATE TABLE custom_clients(organization_id uuid);
   CREATE TABLE domain_assets(id uuid DEFAULT gen_random_uuid(),organization_id uuid,expires_at timestamptz);
   INSERT INTO domain_assets(organization_id,expires_at) VALUES('${org}',now()+interval '1 year');
   CREATE TABLE website_metric_events(organization_id uuid,event_id uuid DEFAULT gen_random_uuid(),created_at timestamptz DEFAULT now());
   CREATE TABLE website_plan_subscriptions(organization_id uuid,period_end timestamptz,plan_id text,status text);
   INSERT INTO website_plan_subscriptions VALUES('${org}',now()+interval '1 year','business','active');
   CREATE TABLE infrastructure_accounts(organization_id uuid,subscription_status text);
   INSERT INTO infrastructure_accounts VALUES('${org}','inactive');
   CREATE TABLE financial_retention(organization_id uuid,invoice text,payment_reference text,amount integer);
   INSERT INTO financial_retention VALUES('${org}','invoice-keep','payment-keep',29000000);
   CREATE TABLE image_uploads(organization_id uuid,url text);
   INSERT INTO image_uploads VALUES('${org}','https://images.example.test/shared.jpg');
  `);
  await db.exec(migration("073_multiple_websites.sql"));
  await db.exec(migration("086_professional_subdomains.sql"));
  await db.exec(migration("088_website_lifecycle.sql"));
  await q("INSERT INTO business_websites(id,organization_id,name,subdomain,template_id,document,published) VALUES($1,$2,'Our additional','our-additional','law-firm',$3::jsonb,true),($4,$5,'Foreign website','foreign-website','law-firm',$3::jsonb,true)", [additional, org, JSON.stringify({ content: "keep additional", media: "https://images.example.test/shared.jpg" }), foreign, other]);
  await q("INSERT INTO website_metric_events(organization_id,site_id,subdomain) VALUES($1,NULL,'our-primary'),($1,$2,'our-additional'),($3,$4,'foreign-website')", [org, additional, other, foreign]);
  const session = { userId: user, organizationId: org };
  const service = load("src/lib/websites/lifecycle.ts", {
    "server-only": {}, "@/lib/custom/service": { query: q }, "@/lib/session": { requireSession: async () => session },
  });
  return { db, q, service, session };
}

test("unpublishing preserves identity, content, custom domain, paid plan and financial history", async () => {
  const f = await fixture();
  try {
    const before = (await f.q("SELECT * FROM business_profiles WHERE organization_id=$1", [org]))[0];
    const change = await f.service.unpublishWebsite("primary");
    assert.deepEqual(change, { siteId: "primary", organizationId: org, subdomain: "our-primary", customDomain: "our.example.test" });
    const after = (await f.q("SELECT * FROM business_profiles WHERE organization_id=$1", [org]))[0];
    assert.equal(after.published, false);
    assert.equal(after.id, before.id);
    assert.deepEqual(after.website_document, before.website_document);
    assert.equal(after.custom_domain_verified, true);
    assert.equal(after.website_revision, before.website_revision + 1);
    assert.equal(after.website_deleted_at, null);
    assert.equal((await f.service.websiteLifecycleInfo("primary")).activePaidPlan, true);
    assert.equal((await f.q("SELECT * FROM financial_retention"))[0].payment_reference, "payment-keep");
    assert.equal((await f.q("SELECT * FROM website_plan_subscriptions"))[0].status, "active");
    assert.equal((await f.q("SELECT event FROM website_lifecycle_events"))[0].event, "UNPUBLISHED");
  } finally { await f.db.close(); }
});

test("soft delete and restore keep both site identities and exact content with a 30-day recovery window", async () => {
  const f = await fixture();
  try {
    for (const [siteId, name] of [["primary", "Our primary"], [additional, "Our additional"]]) {
      await f.service.deleteWebsite({ siteId, confirmation: name });
      const deleted = await f.service.websiteLifecycleInfo(siteId);
      assert.equal(deleted.published, false);
      assert.equal(deleted.canRestore, true);
      assert.equal(new Date(deleted.scheduledPurgeAt) - new Date(deleted.deletedAt), 30 * 86400000);
      assert.equal((await f.service.recentlyDeletedWebsites()).length, 1);
      await f.service.restoreWebsite(siteId);
      const restored = await f.service.websiteLifecycleInfo(siteId);
      assert.equal(restored.deletedAt, null);
      assert.equal(restored.published, false);
      assert.equal((await f.service.recentlyDeletedWebsites()).length, 0);
    }
    assert.deepEqual((await f.q("SELECT website_document FROM business_profiles WHERE organization_id=$1", [org]))[0].website_document, { content: "keep website" });
    assert.equal((await f.q("SELECT document FROM business_websites WHERE id=$1", [additional]))[0].document.content, "keep additional");
    assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains"))[0].n, 4);
    assert.equal((await f.q("SELECT custom_domain FROM business_profiles WHERE organization_id=$1", [org]))[0].custom_domain, "our.example.test");
  } finally { await f.db.close(); }
});

test("deletion requires the exact persisted website name and is not silently repeated", async () => {
  const f = await fixture();
  try {
    for (const confirmation of ["", "wrong website", "our primary", null])
      await assert.rejects(f.service.deleteWebsite({ siteId: "primary", confirmation }), /Type the website name/);
    assert.equal((await f.service.websiteLifecycleInfo("primary")).published, true);
    await f.service.deleteWebsite({ siteId: "primary", confirmation: "Our primary" });
    const original = await f.service.websiteLifecycleInfo("primary");
    await assert.rejects(f.service.deleteWebsite({ siteId: "primary", confirmation: "Our primary" }), /Type the website name/);
    assert.equal((await f.service.websiteLifecycleInfo("primary")).scheduledPurgeAt, original.scheduledPurgeAt);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_lifecycle_events WHERE event='DELETED'"))[0].n, 1);
  } finally { await f.db.close(); }
});

test("only active owners may manage deletion, and website IDs never cross tenants", async () => {
  const f = await fixture();
  try {
    await assert.rejects(f.service.deleteWebsite({ siteId: foreign, confirmation: "Foreign website" }), /Type|changed|access/);
    await assert.rejects(f.service.restoreWebsite(foreign), /unavailable|access/);
    await assert.rejects(f.service.websiteLifecycleInfo(foreign), /not found/);
    for (const role of ["manager", "staff"]) {
      await f.q("UPDATE organization_members SET role=$1", [role]);
      await assert.rejects(f.service.unpublishWebsite("primary"), /Only the business owner/);
      await assert.rejects(f.service.deleteWebsite({ siteId: additional, confirmation: "Our additional" }), /Only the business owner/);
      await assert.rejects(f.service.recentlyDeletedWebsites(), /Only the business owner/);
    }
    await f.q("UPDATE organization_members SET role='owner',active=false");
    await assert.rejects(f.service.restoreWebsite("primary"), /Only the business owner/);
    assert.equal((await f.q("SELECT published FROM business_websites WHERE id=$1", [foreign]))[0].published, true);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_lifecycle_events"))[0].n, 0);
  } finally { await f.db.close(); }
});

test("database guard prevents old deployments from editing, publishing, renaming or extending deletion", async () => {
  const f = await fixture();
  try {
    await f.service.deleteWebsite({ siteId: "primary", confirmation: "Our primary" });
    await f.service.deleteWebsite({ siteId: additional, confirmation: "Our additional" });
    for (const sql of [
      "UPDATE business_profiles SET published=true WHERE organization_id=$1",
      "UPDATE business_profiles SET website_document='{\"bad\":true}' WHERE organization_id=$1",
      "UPDATE business_profiles SET website_template_id='beauty' WHERE organization_id=$1",
      "UPDATE business_profiles SET subdomain='stolen-renamed' WHERE organization_id=$1",
      "UPDATE business_profiles SET website_scheduled_purge_at=now()+interval '90 days' WHERE organization_id=$1",
    ]) await assert.rejects(f.q(sql, [org]), /Restore|reserved|deadline/);
    for (const sql of [
      "UPDATE business_websites SET published=true WHERE id=$1",
      "UPDATE business_websites SET document='{\"bad\":true}' WHERE id=$1",
      "UPDATE business_websites SET name='Renamed' WHERE id=$1",
    ]) await assert.rejects(f.q(sql, [additional]), /Restore/);
    // Shared organization information remains usable while its website is deleted.
    await f.q("UPDATE business_profiles SET email='new@example.test' WHERE organization_id=$1", [org]);
    assert.equal((await f.q("SELECT email FROM business_profiles WHERE organization_id=$1", [org]))[0].email, "new@example.test");
  } finally { await f.db.close(); }
});

test("restoration refuses changed hostname ownership rather than overwriting another tenant", async () => {
  const f = await fixture();
  try {
    await f.service.deleteWebsite({ siteId: additional, confirmation: "Our additional" });
    await f.q("UPDATE website_subdomains SET organization_id=$1 WHERE site_id=$2", [other, additional]);
    await assert.rejects(f.service.restoreWebsite(additional), /unavailable|access/);
    assert.ok((await f.service.websiteLifecycleInfo(additional)).deletedAt);
    assert.equal((await f.q("SELECT organization_id FROM website_subdomains WHERE site_id=$1", [additional]))[0].organization_id, other);
  } finally { await f.db.close(); }
});

async function makeDue(f) {
  // Test clock fixture only: production cannot change an existing recovery deadline.
  await f.db.exec("ALTER TABLE business_profiles DISABLE TRIGGER website_lifecycle_guard; ALTER TABLE business_websites DISABLE TRIGGER website_lifecycle_guard;");
  await f.q("UPDATE business_profiles SET published=false,website_deleted_at=now()-interval '31 days',website_scheduled_purge_at=now()-interval '1 day',website_deleted_by=$2 WHERE organization_id=$1", [org, user]);
  await f.q("UPDATE business_websites SET published=false,deleted_at=now()-interval '31 days',scheduled_purge_at=now()-interval '1 day',deleted_by=$2 WHERE id=$1", [additional, user]);
  await f.db.exec("ALTER TABLE business_profiles ENABLE TRIGGER website_lifecycle_guard; ALTER TABLE business_websites ENABLE TRIGGER website_lifecycle_guard;");
}

test("expired recovery cannot restore even before housekeeping runs", async () => {
  const f = await fixture();
  try {
    await makeDue(f);
    for (const id of ["primary", additional]) {
      assert.equal((await f.service.websiteLifecycleInfo(id)).canRestore, false);
      await assert.rejects(f.service.restoreWebsite(id), /unavailable|access/);
    }
  } finally { await f.db.close(); }
});

test("bounded permanent cleanup is retry-safe and preserves accounts, billing, domains and shared assets", async () => {
  const f = await fixture();
  try {
    await makeDue(f);
    assert.deepEqual(await f.service.purgeDeletedWebsites(1), { purged: 1 });
    assert.deepEqual(await f.service.purgeDeletedWebsites(1), { purged: 1 });
    assert.deepEqual(await f.service.purgeDeletedWebsites(), { purged: 0 });
    assert.equal((await f.service.recentlyDeletedWebsites()).length, 0);
    const primary = (await f.q("SELECT * FROM business_profiles WHERE organization_id=$1", [org]))[0];
    const site = (await f.q("SELECT * FROM business_websites WHERE id=$1", [additional]))[0];
    assert.deepEqual(primary.website_document, {});
    assert.equal(primary.website_template_id, "");
    assert.deepEqual(site.document, {});
    assert.equal(site.template_id, "");
    assert.ok(primary.website_purged_at);
    assert.ok(site.purged_at);
    assert.equal(primary.custom_domain, "our.example.test");
    assert.equal(primary.logo_url, "https://images.example.test/shared.jpg");
    assert.equal((await f.q("SELECT count(*)::int n FROM organizations"))[0].n, 2);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains"))[0].n, 4);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_metric_events"))[0].n, 1);
    assert.equal((await f.q("SELECT organization_id FROM website_metric_events"))[0].organization_id, other);
    for (const table of ["website_plan_subscriptions", "financial_retention", "domain_assets", "image_uploads"])
      assert.equal((await f.q(`SELECT count(*)::int n FROM ${table}`))[0].n, 1);
    assert.equal((await f.q("SELECT document FROM business_websites WHERE id=$1", [foreign]))[0].document.content, "keep additional");
    assert.equal((await f.q("SELECT count(*)::int n FROM website_lifecycle_events WHERE event='PURGED'"))[0].n, 2);
    await assert.rejects(f.service.restoreWebsite("primary"), /unavailable|access/);
  } finally { await f.db.close(); }
});

test("migration replay preserves deletion state, deadlines and hostname reservations", async () => {
  const f = await fixture();
  try {
    await f.service.deleteWebsite({ siteId: additional, confirmation: "Our additional" });
    const before = await f.service.websiteLifecycleInfo(additional);
    await f.db.exec(migration("088_website_lifecycle.sql"));
    assert.deepEqual(await f.service.websiteLifecycleInfo(additional), before);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_lifecycle_events"))[0].n, 1);
    assert.equal((await f.q("SELECT subdomain FROM website_subdomains WHERE site_id=$1", [additional]))[0].subdomain, "our-additional");
  } finally { await f.db.close(); }
});

test("invalid website identities and unbounded cleanup requests are rejected", async () => {
  const f = await fixture();
  try {
    for (const id of ["", "another", "primary' OR true", null]) await assert.rejects(f.service.unpublishWebsite(id), /valid website/);
    for (const batch of [0, -1, 101, Infinity, 1.5]) await assert.rejects(f.service.purgeDeletedWebsites(batch), /cleanup batch/);
  } finally { await f.db.close(); }
});

test("legacy paid-plan warnings remain visible and membership is rechecked atomically before deletion", async () => {
  const f = await fixture();
  try {
    await f.q("DELETE FROM website_plan_subscriptions");
    await f.q("UPDATE infrastructure_accounts SET subscription_status='past_due'");
    const info = await f.service.websiteLifecycleInfo("primary");
    assert.equal(info.activePaidPlan, true);
    assert.equal(info.billingUrl, "/business/settings?tab=infrastructure");
    const revokedBetweenReadAndWrite = load("src/lib/websites/lifecycle.ts", {
      "server-only": {},
      "@/lib/session": { requireSession: async () => f.session },
      "@/lib/custom/service": { query: async (sql, params) => {
        if (sql.includes("WITH changed AS(")) await f.q("UPDATE organization_members SET active=false");
        return f.q(sql, params);
      } },
    });
    await assert.rejects(revokedBetweenReadAndWrite.deleteWebsite({ siteId: "primary", confirmation: "Our primary" }), /Type the website name|changed/);
    assert.equal((await f.q("SELECT website_deleted_at FROM business_profiles WHERE organization_id=$1", [org]))[0].website_deleted_at, null);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_lifecycle_events"))[0].n, 0);
  } finally { await f.db.close(); }
});
