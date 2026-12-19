import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import * as templates from "../src/lib/website-templates.ts";
import * as subdomains from "../src/lib/subdomain.ts";
import { load } from "./fixtures/lifecycle-db.mjs";

const organization = "10000000-0000-4000-8000-000000000001";

test("prepared template catalogue excludes blank choices while retaining both legacy renderers", () => {
  for (const id of ["blank-website", "blank-landing"]) {
    const template = templates.getWebsiteTemplate(id);
    assert.ok(template);
    assert.equal(templates.getSelectableWebsiteTemplate(id), undefined);
    assert.equal(templates.isSelectableWebsiteTemplate(template), false);
    const document = templates.parseWebsiteDocument(templates.templateDraft(id, "Existing business"));
    assert.equal(document.brandName, "Existing business");
    assert.equal(document.blank, true);
    assert.equal(templates.templateLoginPath(id), "/login");
    assert.equal(templates.templateEditorPath(id), "/business/templates");
  }
  assert.ok(templates.getSelectableWebsiteTemplate(templates.defaultWebsiteTemplateId));
  assert.equal(templates.websiteTemplates.length - templates.selectableWebsiteTemplates.length, 2);
  for (const template of templates.selectableWebsiteTemplates) {
    assert.notEqual(template.kind, "blank");
    assert.notEqual(template.document.blank, true);
  }
});

test("new customer websites reject blank identifiers before any website insert", async () => {
  const inserts = [];
  const service = load("src/lib/websites/service.ts", {
    "server-only": {},
    "@/lib/custom/service": { query: async (sql, params) => {
      if (sql.includes("SELECT role FROM organization_members")) return [{ role: "owner" }];
      inserts.push({ sql, params });
      return [{ id: "new-website" }];
    } },
    "@/lib/session": { requireSession: async () => ({ organizationId: organization, userId: organization }) },
    "@/lib/db/organizations": {}, "./model": {}, "./rename": {},
    "@/lib/website-templates": templates,
    "@/lib/subdomain": subdomains,
    "@/lib/security/auth-rate-limit": { authRateLimit: async () => {} },
  });
  for (const templateId of ["blank-website", "blank-landing", "not-a-template"]) {
    await assert.rejects(service.createWebsite({ name: "New business", subdomain: "newbusiness", templateId }), /Choose a website/);
  }
  assert.equal(inserts.length, 0);
  assert.equal(await service.createWebsite({ name: "New business", subdomain: "newbusiness", templateId: "hair-salon" }), "new-website");
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].params[3], "hair-salon");
});

test("primary site SQL preserves legacy blank editing but atomically rejects switching a new or prepared site to blank", async () => {
  const db = new PGlite();
  const q = async (sql, params) => (await db.query(sql, params)).rows;
  const storage = load("src/lib/website-template-store.ts", { "./website-templates": templates });
  try {
    await db.exec(`CREATE TABLE business_profiles(organization_id uuid PRIMARY KEY,website_template_id text DEFAULT '',website_document jsonb DEFAULT '{}',website_revision int DEFAULT 0,theme_color text,published boolean DEFAULT false,subdomain text DEFAULT '',website_deleted_at timestamptz,website_purged_at timestamptz);CREATE TABLE website_subdomains(subdomain text,organization_id uuid,site_id uuid,is_alias boolean DEFAULT false);`);
    await q("INSERT INTO business_profiles(organization_id) VALUES($1)", [organization]);
    const save = (templateId, revision = 0) => storage.saveTemplateDocument(q, { organizationId: organization, templateId, document: templates.templateDraft(templateId, "Existing business"), revision, published: false });
    await assert.rejects(save("blank-website"), /website changed/);
    assert.equal((await q("SELECT website_template_id FROM business_profiles"))[0].website_template_id, "");
    await q("UPDATE business_profiles SET website_template_id='blank-website'");
    assert.equal((await save("blank-website")).website_revision, 1);
    await assert.rejects(save("blank-landing", 1), /website changed/);
    assert.equal((await save("hair-salon", 1)).website_template_id, "hair-salon");
    await assert.rejects(save("blank-website", 2), /website changed/);
    assert.equal((await q("SELECT website_template_id FROM business_profiles"))[0].website_template_id, "hair-salon");
  } finally { await db.close(); }
});

test("client website new drafts reject blank choices without changing existing preview or draft rows", async () => {
  const store = load("src/lib/client-websites/store.ts", {
    "./model": {}, "@/lib/website-templates": templates,
  });
  let writes = 0;
  for (const templateId of ["blank-website", "blank-landing"]) {
    await assert.rejects(store.createDraft(async () => { writes++; return []; }, organization, { templateId }), /professional JKTL template/);
  }
  assert.equal(writes, 0);
});

test("available Main repository uses the same prepared catalogue eligibility", async () => {
  const main = await import("../../jktl-main/lib/website-templates.ts");
  assert.deepEqual(main.selectableWebsiteTemplates.map(t => t.id), templates.selectableWebsiteTemplates.map(t => t.id));
  for (const repo of ["../src", "../../jktl-main"]) {
    const gallery = readFileSync(new URL(`${repo}/components/templates/TemplateGallery.tsx`, import.meta.url), "utf8");
    assert.match(gallery, /selectableWebsiteTemplates/);
    assert.doesNotMatch(gallery, /Blank templates|blank starting|Start with a blank layout/);
  }
  const landing = readFileSync(new URL('../../jktl-main/app/landing-pages/page.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(landing, /template=blank-landing|Start a blank landing page/);
  assert.match(landing, /href="#landing-designs"/);
  for (const repo of ['../src', '../../jktl-main']) {
    const pricing = readFileSync(new URL(`${repo}/components/pricing/WebsitePricing.tsx`, import.meta.url), 'utf8');
    assert.doesNotMatch(pricing, /blank canvases|\+ blanks|template or blank canvas/);
  }
});
