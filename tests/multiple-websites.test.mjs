import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { load } from "./fixtures/lifecycle-db.mjs";
import * as templates from "../src/lib/website-templates.ts";
import * as subdomains from "../src/lib/subdomain.ts";
import * as metrics from "../src/lib/site-metrics.ts";
const org = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  other = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  user = "cccccccc-cccc-cccc-cccc-cccccccccccc";
async function fixture() {
  const db = new PGlite(),
    q = async (s, p = []) => (await db.query(s, p)).rows;
  await db.exec(
    `CREATE TABLE organizations(id uuid PRIMARY KEY);INSERT INTO organizations VALUES('${org}'),('${other}');CREATE TABLE organization_members(organization_id uuid,user_id uuid,role text,active boolean);INSERT INTO organization_members VALUES('${org}','${user}','owner',true),('${other}','${user}','owner',true);CREATE TABLE business_profiles(id uuid DEFAULT gen_random_uuid(),organization_id uuid UNIQUE REFERENCES organizations(id),display_name text,subdomain text UNIQUE,published boolean,website_template_id text,website_document jsonb,website_revision int DEFAULT 0,custom_domain text DEFAULT '',custom_domain_verified boolean DEFAULT false,theme_color text,city text DEFAULT 'Lagos',state text DEFAULT 'Lagos',business_type text DEFAULT 'beauty');INSERT INTO business_profiles(organization_id,display_name,subdomain,published,website_template_id,website_document,custom_domain,custom_domain_verified) VALUES('${org}','Original','original',true,'law-firm','{}','original.example.com',true),('${other}','Other','',false,'','{}','',false);CREATE TABLE custom_projects(id uuid,name text,website_url text,status text,organization_id uuid,billing_only boolean DEFAULT false,created_at timestamptz DEFAULT now());CREATE TABLE website_metric_events(organization_id uuid,event_id uuid,template_id text,page_kind text,event_type text,created_at timestamptz DEFAULT now(),UNIQUE(organization_id,event_id));CREATE TABLE website_plan_subscriptions(organization_id uuid,period_end timestamptz,plan_id text);CREATE TABLE services(organization_id uuid,active boolean,category text,name text);CREATE TABLE products(organization_id uuid,active boolean,category text,name text);CREATE TABLE testimonials(organization_id uuid,created_at timestamptz);`,
  );
  await db.exec(readFileSync("migrations/073_multiple_websites.sql", "utf8"));
  await db.exec(readFileSync("migrations/086_professional_subdomains.sql", "utf8"));
  await db.exec("CREATE TABLE infrastructure_accounts(organization_id uuid,subscription_status text)");
  await db.exec(readFileSync("migrations/088_website_lifecycle.sql", "utf8"));
  let session = { organizationId: org, userId: user };
  const model = load("src/lib/websites/model.ts", {
    "@/lib/subdomain": subdomains,
  });
  const rename = load("src/lib/websites/rename.ts", {
    "@/lib/subdomain": subdomains,
  });
  const rateLimit = { calls: [], blocked: false };
  const base = async (id) => {
    const r = (
      await q("SELECT * FROM business_profiles WHERE organization_id=$1", [id])
    )[0];
    return {
      ...r,
      id: r.id,
      organizationId: id,
      displayName: r.display_name,
      businessType: r.business_type,
      subdomain: r.subdomain,
      published: r.published,
      websiteTemplateId: r.website_template_id,
      websiteRevision: r.website_revision,
      customDomain: r.custom_domain,
      customDomainVerified: r.custom_domain_verified,
      websiteDeletedAt: r.website_deleted_at,
      websitePurgedAt: r.website_purged_at,
    };
  };
  const service = load("src/lib/websites/service.ts", {
    "server-only": {},
    "@/lib/custom/service": { query: q },
    "@/lib/session": { requireSession: async () => session },
    "@/lib/db/organizations": { getBusinessProfile: base },
    "./model": model,
    "./rename": rename,
    "@/lib/website-templates": templates,
    "@/lib/subdomain": subdomains,
    "@/lib/security/auth-rate-limit": {
      authRateLimit: async (...args) => {
        rateLimit.calls.push(args);
        if (rateLimit.blocked) throw Error("Too many requests. Please try again shortly.");
      },
    },
  });
  const lifecycle = load("src/lib/websites/lifecycle.ts", {
    "server-only": {},
    "@/lib/custom/service": { query: q },
    "@/lib/session": { requireSession: async () => session },
  });
  const templateStore = load("src/lib/website-template-store.ts", { "./website-templates": templates });
  const sql = (parts, ...p) =>
    q(
      parts.reduce((a, t, i) => a + (i ? "$" + i : "") + t, ""),
      p,
    );
  const pub = load("src/lib/db/public.ts", {
    "server-only": {},
    "./client": { getSql: () => sql },
    "./rows": {
      kobo: Number,
      isoDate: (s) => (s instanceof Date ? s.toISOString() : s),
    },
  });
  return {
    db,
    q,
    model,
    service,
    lifecycle,
    templateStore,
    pub,
    rateLimit,
    switchOrg: (id) => (session.organizationId = id),
  };
}
test("additional sites retain independent documents, primary site and unique addresses", async () => {
  const f = await fixture();
  try {
    const id = await f.service.createWebsite({
      name: "Second website",
      subdomain: "second-site",
      templateId: "law-firm",
    });
    const second = await f.service.createWebsite({
      name: "Campaign",
      subdomain: "campaign-site",
      templateId: "law-firm-launch",
    });
    assert.notEqual(id, second);
    assert.equal((await f.service.websiteList()).sites.length, 3);
    await assert.rejects(
      () =>
        f.service.createWebsite({
          name: "Collision",
          subdomain: "original",
          templateId: "law-firm",
        }),
      (e) => e.code === "23505",
    );
    await assert.rejects(
      () =>
        f.q(
          "UPDATE business_profiles SET subdomain='second-site' WHERE organization_id=$1",
          [org],
        ),
      (e) => e.code === "23505",
    );
    assert.equal(
      (
        await f.q(
          "SELECT subdomain FROM business_profiles WHERE organization_id=$1",
          [org],
        )
      )[0].subdomain,
      "original",
    );
    const check = await f.service.addressCheck("second-site");
    assert.equal(check.available, false);
    assert.ok(check.suggestions.length);
    assert.ok(!check.suggestions.includes("original"));
    assert.equal(
      (await f.service.addressCheck("second-site", id)).available,
      true,
    );
    assert.equal(
      (await f.service.addressCheck("second-site", "primary")).available,
      false,
    );
    const doc = templates.templateDraft("law-firm", "Second website");
    doc.headline = "Independent content";
    await f.service.saveWebsite({
      id,
      templateId: "law-firm",
      document: doc,
      revision: 0,
      published: true,
    });
    assert.equal(
      (
        await f.q(
          "SELECT website_revision FROM business_profiles WHERE organization_id=$1",
          [org],
        )
      )[0].website_revision,
      0,
    );
    assert.equal((await f.service.loadWebsite(second)).published, false);
    await assert.rejects(
      () =>
        f.service.saveWebsite({
          id,
          templateId: "law-firm",
          document: doc,
          revision: 0,
          published: true,
        }),
      /changed in another session/,
    );
    await f.db.exec(
      readFileSync("migrations/073_multiple_websites.sql", "utf8"),
    );
    assert.equal((await f.service.loadWebsite(id)).revision, 1);
  } finally {
    await f.db.close();
  }
});
test("public routing hides drafts and uses each site content and canonical address", async () => {
  const f = await fixture();
  try {
    const id = await f.service.createWebsite({
      name: "Independent",
      subdomain: "independent",
      templateId: "law-firm",
    });
    assert.equal(await f.pub.getPublicSiteBySubdomain("independent"), null);
    await f.service.saveWebsite({
      id,
      templateId: "law-firm",
      document: templates.templateDraft("law-firm", "Independent"),
      revision: 0,
      published: true,
    });
    const site = await f.pub.getPublicSiteBySubdomain("independent");
    assert.equal(site.profile.subdomain, "independent");
    assert.equal(site.profile.customDomainVerified, false);
    assert.equal(site.profile.customDomain, "");
    assert.equal(site.profile.websiteDocument.brandName, "Independent");
    assert.equal(site.profile.organizationId, org);
    assert.equal(await f.pub.getOrganizationIdBySubdomain("independent"), org);
    assert.equal(
      (await f.pub.getPublicSiteBySubdomain("original")).profile.subdomain,
      "original",
    );
  } finally {
    await f.db.close();
  }
});
test("cross-organization and staff writes fail; metrics are isolated even with the same template", async () => {
  const f = await fixture();
  try {
    const id = await f.service.createWebsite({
      name: "Owned",
      subdomain: "owned-site",
      templateId: "law-firm",
    });
    f.switchOrg(other);
    assert.equal(await f.service.loadWebsite(id), null);
    await assert.rejects(
      () =>
        f.service.saveWebsite({
          id,
          templateId: "law-firm",
          document: templates.templateDraft("law-firm"),
          revision: 0,
          published: true,
        }),
      /changed/,
    );
    assert.equal((await f.service.websiteList()).sites.length, 0);
    f.switchOrg(org);
    await f.q(
      "UPDATE organization_members SET role='staff' WHERE organization_id=$1",
      [org],
    );
    await assert.rejects(
      () =>
        f.service.createWebsite({
          name: "No",
          subdomain: "not-allowed",
          templateId: "law-firm",
        }),
      /owner or manager/,
    );
    await metrics.recordSiteEvent(f.q, {
      organizationId: org,
      templateId: "law-firm",
      eventId: crypto.randomUUID(),
      event: "view",
      kind: "website",
      siteId: id,
      subdomain: "owned-site",
    });
    await metrics.recordSiteEvent(f.q, {
      organizationId: org,
      templateId: "law-firm",
      eventId: crypto.randomUUID(),
      event: "view",
      kind: "website",
      subdomain: "original",
    });
    assert.equal((await metrics.siteMetrics(f.q, org, id))[0].views, 1);
    assert.equal((await metrics.siteMetrics(f.q, org, "primary"))[0].views, 1);
    assert.equal((await metrics.siteMetrics(f.q, org))[0].views, 2);
  } finally {
    await f.db.close();
  }
});

test("website service exposes owner rename access and applies an action-specific rate limit", async () => {
  const f = await fixture();
  try {
    const id = await f.service.createWebsite({
      name: "Campaign",
      subdomain: "owner-campaign",
      templateId: "law-firm",
    });
    const owner = await f.service.websiteList();
    assert.equal(owner.canManage, true);
    assert.equal(owner.canRename, true);
    f.rateLimit.calls.length = 0;
    const renamed = await f.service.renameWebsite({
      siteId: id,
      previousSubdomain: "owner-campaign",
      subdomain: "  Professional-Campaign  ",
    });
    assert.equal(renamed.subdomain, "professional-campaign");
    assert.deepEqual(f.rateLimit.calls, [[user, "website-address-rename", 5, 86400]]);
    assert.equal((await f.service.loadWebsite(id)).revision, 1);
    assert.equal((await f.service.addressCheck("owner-campaign", id)).available, true);
    assert.equal((await f.service.addressCheck("owner-campaign", "primary")).available, false);
    assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain='owner-campaign'"))[0].is_alias, true);

    f.rateLimit.blocked = true;
    await assert.rejects(
      f.service.renameWebsite({ siteId: "primary", previousSubdomain: "original", subdomain: "limited-name" }),
      /Too many requests/,
    );
    f.rateLimit.blocked = false;
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [org]))[0].subdomain, "original");
    assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains WHERE subdomain='limited-name'"))[0].n, 0);

    await f.q("UPDATE organization_members SET role='manager' WHERE organization_id=$1", [org]);
    const manager = await f.service.websiteList();
    assert.equal(manager.canManage, true);
    assert.equal(manager.canRename, false);
    const rateCalls = f.rateLimit.calls.length;
    await assert.rejects(
      f.service.renameWebsite({ siteId: id, previousSubdomain: "professional-campaign", subdomain: "manager-renamed" }),
      /Only the business owner/,
    );
    assert.equal(f.rateLimit.calls.length, rateCalls);
    await f.service.saveWebsite({ id, templateId: "law-firm", document: templates.templateDraft("law-firm", "Managed content"), revision: 1, published: true });
    assert.equal((await f.service.loadWebsite(id)).revision, 2);

    await f.q("UPDATE organization_members SET role='staff' WHERE organization_id=$1", [org]);
    const staff = await f.service.websiteList();
    assert.equal(staff.canManage, false);
    assert.equal(staff.canRename, false);
    await assert.rejects(f.service.renameWebsite({ siteId: id, previousSubdomain: "professional-campaign", subdomain: "staff-renamed" }), /owner or manager/);

    f.switchOrg(other);
    await assert.rejects(f.service.renameWebsite({ siteId: id, previousSubdomain: "professional-campaign", subdomain: "foreign-renamed" }), /changed|owner access/);
    await assert.rejects(f.service.addressCheck("professional-campaign", id), /Website not found/);
    assert.equal((await f.q("SELECT subdomain FROM business_websites WHERE id=$1", [id]))[0].subdomain, "professional-campaign");
  } finally {
    await f.db.close();
  }
});

test("empty primary drafts have no public link and an owner can claim their first address", async () => {
  const f = await fixture();
  try {
    f.switchOrg(other);
    await f.q("UPDATE business_profiles SET website_template_id='law-firm',website_document=$1::jsonb WHERE organization_id=$2", [JSON.stringify(templates.templateDraft("law-firm", "First website")), other]);
    const list = await f.service.websiteList();
    assert.equal(list.sites.length, 1);
    assert.equal(list.sites[0].id, "primary");
    assert.equal(list.sites[0].subdomain, "");
    assert.equal(list.sites[0].url, "");
    assert.equal(list.sites[0].published, false);
    await f.service.renameWebsite({ siteId: "primary", previousSubdomain: "", subdomain: "first-professional" });
    const after = await f.service.websiteList();
    assert.equal(after.sites[0].url, "https://first-professional.jktl.com.ng");
    assert.equal(after.sites[0].published, false);
    assert.equal(after.sites[0].revision, 1);
    assert.deepEqual(await f.q("SELECT subdomain,is_alias FROM website_subdomains WHERE organization_id=$1", [other]), [{ subdomain: "first-professional", is_alias: false }]);
  } finally {
    await f.db.close();
  }
});

test("address suggestions use business context and remove names already reserved", async () => {
  const f = await fixture();
  try {
    for (const subdomain of ["glamstudio", "glamstudiong"]) {
      await f.service.createWebsite({ name: "Glam Studio", subdomain, templateId: "law-firm" });
    }
    const contextual = await f.service.addressCheck("glamstudio", undefined, { name: "Glam Studio", city: "Port Harcourt", state: "Rivers", category: "Beauty" });
    assert.equal(contextual.available, false);
    assert.deepEqual(contextual.suggestions, ["glamstudioph", "glamstudiobeauty", "glamstudiorivers", "glamstudioonline", "glamstudiohq"]);
    const fallback = await f.service.addressCheck("glamstudio", undefined, { name: 7, city: null, state: [], category: {} });
    assert.deepEqual(fallback.suggestions, ["glamstudiolag", "glamstudiobeauty", "glamstudiolagos", "glamstudioonline", "glamstudiohq"]);
    for (const suggestion of [...contextual.suggestions, ...fallback.suggestions]) {
      assert.equal(subdomains.subdomainFormatError(suggestion), null);
      assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains WHERE subdomain=$1", [suggestion]))[0].n, 0);
    }
  } finally {
    await f.db.close();
  }
});

test("website creation and rename reject malformed requested addresses before changing state", async () => {
  const f = await fixture();
  try {
    for (const subdomain of ["", "ab", "bad--address", "-invalid", "x".repeat(31), "api", "jktl-support", null, 42]) {
      await assert.rejects(f.service.createWebsite({ name: "Invalid", subdomain, templateId: "law-firm" }), /Choose|Must|That|Lowercase/);
      await assert.rejects(f.service.renameWebsite({ siteId: "primary", previousSubdomain: "original", subdomain }), /Choose|Must|That|Lowercase/);
    }
    for (const name of ["", " ", "x".repeat(161), null, 42]) {
      await assert.rejects(f.service.createWebsite({ name, subdomain: "valid-address", templateId: "law-firm" }), /Choose a website name/);
    }
    assert.equal((await f.q("SELECT count(*)::int n FROM business_websites"))[0].n, 0);
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [org]))[0].subdomain, "original");
    assert.equal((await f.q("SELECT count(*)::int n FROM website_address_changes"))[0].n, 0);
  } finally {
    await f.db.close();
  }
});

test("publishing requires a usable address reserved for the exact organization and website", async () => {
  const f = await fixture();
  try {
    const document = templates.templateDraft("law-firm", "Guarded website");
    const empty = (await f.q("INSERT INTO business_websites(organization_id,name,subdomain,template_id,document) VALUES($1,'Empty draft','','law-firm',$2::jsonb) RETURNING id", [org, JSON.stringify(document)]))[0].id;
    await assert.rejects(f.service.saveWebsite({ id: empty, templateId: "law-firm", document, revision: 0, published: true }), /changed in another session/);
    assert.equal((await f.service.loadWebsite(empty)).published, false);
    await f.service.saveWebsite({ id: empty, templateId: "law-firm", document, revision: 0, published: false });
    assert.equal((await f.service.loadWebsite(empty)).revision, 1);

    const id = await f.service.createWebsite({ name: "Guarded website", subdomain: "guarded-website", templateId: "law-firm" });
    const publish = () => f.service.saveWebsite({ id, templateId: "law-firm", document, revision: 0, published: true });
    await f.q("DELETE FROM website_subdomains WHERE site_id=$1", [id]);
    await assert.rejects(publish(), /changed in another session/);
    await f.q("INSERT INTO website_subdomains(subdomain,organization_id,site_id) VALUES('guarded-website',$1,$2)", [other, id]);
    await assert.rejects(publish(), /changed in another session/);
    await f.q("UPDATE website_subdomains SET organization_id=$1,site_id=$2 WHERE subdomain='guarded-website'", [org, crypto.randomUUID()]);
    await assert.rejects(publish(), /changed in another session/);
    await f.q("UPDATE website_subdomains SET site_id=$1,is_alias=true WHERE subdomain='guarded-website'", [id]);
    await assert.rejects(publish(), /changed in another session/);
    assert.equal((await f.service.loadWebsite(id)).revision, 0);
    assert.equal((await f.service.loadWebsite(id)).published, false);
    await f.q("UPDATE website_subdomains SET site_id=$1,is_alias=false WHERE subdomain='guarded-website'", [id]);
    await publish();
    assert.equal((await f.service.loadWebsite(id)).published, true);
  } finally {
    await f.db.close();
  }
});

test("deleting a primary site hides its public and booking routes while additional sites and custom-domain reservations survive", async () => {
  const f = await fixture();
  try {
    await f.service.renameWebsite({ siteId: "primary", previousSubdomain: "original", subdomain: "primary-current" });
    const id = await f.service.createWebsite({ name: "Independent active site", subdomain: "independent-active", templateId: "law-firm" });
    const document = templates.templateDraft("law-firm", "Independent active site");
    await f.service.saveWebsite({ id, templateId: "law-firm", document, revision: 0, published: true });
    assert.ok(await f.pub.getPublicSiteBySubdomain("primary-current"));
    assert.ok(await f.pub.getPublicSiteBySubdomain("original"));
    assert.ok(await f.pub.getPublicSiteBySubdomain("independent-active"));
    await f.lifecycle.deleteWebsite({ siteId: "primary", confirmation: "Original" });
    for (const slug of ["primary-current", "original"]) {
      assert.equal(await f.pub.getPublicSiteBySubdomain(slug), null);
      assert.equal(await f.pub.getOrganizationIdBySubdomain(slug), null);
    }
    assert.equal((await f.pub.getPublicSiteBySubdomain("independent-active")).profile.id, id);
    assert.equal(await f.pub.getOrganizationIdBySubdomain("independent-active"), org);
    assert.equal(await f.pub.getSubdomainByCustomDomain("original.example.com"), "primary-current");
    assert.deepEqual((await f.service.websiteList()).sites.map((site) => site.id), [id]);
    await assert.rejects(f.templateStore.saveTemplateDocument(f.q, {
      organizationId: org, templateId: "law-firm", document: templates.templateDraft("law-firm", "Original"), revision: 2, published: true,
    }), /changed in another session/);
    await assert.rejects(f.service.renameWebsite({ siteId: "primary", previousSubdomain: "primary-current", subdomain: "deleted-renamed" }), /changed|access/);
    await f.lifecycle.restoreWebsite("primary");
    assert.equal(await f.pub.getPublicSiteBySubdomain("primary-current"), null);
    assert.equal(await f.pub.getOrganizationIdBySubdomain("primary-current"), org);
    assert.equal((await f.lifecycle.websiteLifecycleInfo("primary")).published, false);
    const restored = (await f.q("SELECT website_revision FROM business_profiles WHERE organization_id=$1", [org]))[0];
    await f.templateStore.saveTemplateDocument(f.q, { organizationId: org, templateId: "law-firm", document: templates.templateDraft("law-firm", "Original"), revision: restored.website_revision, published: true });
    assert.ok(await f.pub.getPublicSiteBySubdomain("primary-current"));
    assert.ok(await f.pub.getPublicSiteBySubdomain("original"));
  } finally { await f.db.close(); }
});

test("additional deleted sites and aliases are hidden and cannot be edited or renamed before recovery", async () => {
  const f = await fixture();
  try {
    const id = await f.service.createWebsite({ name: "Temporary campaign", subdomain: "temporary-campaign", templateId: "law-firm" });
    const document = templates.templateDraft("law-firm", "Temporary campaign");
    await f.service.saveWebsite({ id, templateId: "law-firm", document, revision: 0, published: true });
    await f.service.renameWebsite({ siteId: id, previousSubdomain: "temporary-campaign", subdomain: "campaign-current" });
    assert.equal((await f.pub.getPublicSiteBySubdomain("temporary-campaign")).profile.id, id);
    await f.lifecycle.deleteWebsite({ siteId: id, confirmation: "Temporary campaign" });
    for (const slug of ["campaign-current", "temporary-campaign"]) {
      assert.equal(await f.pub.getPublicSiteBySubdomain(slug), null);
      assert.equal(await f.pub.getOrganizationIdBySubdomain(slug), null);
      assert.equal((await f.service.addressCheck(slug)).available, false);
    }
    assert.equal(await f.service.loadWebsite(id), null);
    await assert.rejects(f.service.saveWebsite({ id, templateId: "law-firm", document, revision: 3, published: true }), /changed in another session/);
    await assert.rejects(f.service.renameWebsite({ siteId: id, previousSubdomain: "campaign-current", subdomain: "deleted-campaign" }), /changed|access/);
    assert.ok(await f.pub.getPublicSiteBySubdomain("original"));
    assert.deepEqual((await f.service.websiteList()).sites.map((site) => site.id), ["primary"]);
    await f.lifecycle.restoreWebsite(id);
    const restored = await f.service.loadWebsite(id);
    assert.equal(restored.published, false);
    assert.deepEqual(restored.document, document);
    assert.equal(await f.pub.getPublicSiteBySubdomain("campaign-current"), null);
    await f.service.saveWebsite({ id, templateId: "law-firm", document, revision: restored.revision, published: true });
    assert.equal((await f.pub.getPublicSiteBySubdomain("campaign-current")).profile.id, id);
    assert.equal((await f.pub.getPublicSiteBySubdomain("temporary-campaign")).profile.id, id);
  } finally { await f.db.close(); }
});
