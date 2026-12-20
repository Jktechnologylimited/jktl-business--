import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import * as subdomains from "../src/lib/subdomain.ts";
import * as catalogue from "../src/lib/website-templates.ts";
import { templateDraft } from "../src/lib/website-templates.ts";
import { load } from "./fixtures/lifecycle-db.mjs";

const { saveTemplateDocument } = load("src/lib/website-template-store.ts", { "./website-templates": catalogue });

const organizationId = "10000000-0000-4000-8000-000000000001";
const userId = "10000000-0000-4000-8000-000000000002";
const legacyAddress = "established-business-address-longer-than-thirty-characters";
const settings = (subdomain, published = false) => ({
  subdomain, published, tagline: "Saved business tagline", themeColor: "#123456",
  logoUrl: null, coverPhotoUrl: null, aboutText: "Business information",
  instagramUrl: "", tiktokUrl: "", facebookUrl: "", snapchatUrl: "", fontPairId: "classic",
});

async function fixture(subdomain = "original", role = "owner") {
  const db = new PGlite();
  const q = async (text, params = []) => (await db.query(text, params)).rows;
  try {
    await db.exec(`
      CREATE TABLE organizations(id uuid PRIMARY KEY,name text,slug text UNIQUE);
      CREATE TABLE organization_members(organization_id uuid,user_id uuid,role text,active boolean);
      CREATE TABLE business_profiles(
        id uuid DEFAULT gen_random_uuid(),organization_id uuid PRIMARY KEY REFERENCES organizations(id),
        business_type text DEFAULT 'general',display_name text DEFAULT 'Existing business',
        subdomain text NOT NULL UNIQUE,published boolean DEFAULT false,
        tagline text DEFAULT 'Original tagline',theme_color text DEFAULT '#ffffff',logo_url text,cover_photo_url text,
        about_text text DEFAULT '',about_long text DEFAULT '',instagram_url text DEFAULT '',tiktok_url text DEFAULT '',
        facebook_url text DEFAULT '',snapchat_url text DEFAULT '',font_pair_id text DEFAULT 'classic',
        website_template_id text DEFAULT '',website_document jsonb DEFAULT '{}',website_revision int DEFAULT 0
      );
      CREATE TABLE website_metric_events(organization_id uuid,created_at timestamptz DEFAULT now());
    `);
    await q("INSERT INTO organizations VALUES($1,'Existing business','existing-account')", [organizationId]);
    await q("INSERT INTO organization_members VALUES($1,$2,$3,true)", [organizationId, userId, role]);
    // Seed existing addresses before the stricter migration, as on a live upgrade.
    await q("INSERT INTO business_profiles(organization_id,subdomain) VALUES($1,$2)", [organizationId, subdomain]);
    for (const filename of ["073_multiple_websites.sql", "086_professional_subdomains.sql"])
      await db.exec(readFileSync(new URL(`../migrations/${filename}`, import.meta.url), "utf8"));
    const sql = (parts, ...params) => q(parts.reduce((text, part, i) => text + part + (i < params.length ? `$${i + 1}` : ""), ""), params);
    sql.query = q;
    const organizations = load("src/lib/db/organizations.ts", {
      "./client": { getSql: () => sql }, "./entitlements": {}, "./rows": {},
    });
    const session = { requireSession: async () => ({ organizationId, userId }) };
    const rename = load("src/lib/websites/rename.ts", { "@/lib/subdomain": subdomains });
    const websites = load("src/lib/websites/service.ts", {
      "server-only": {}, "@/lib/custom/service": { query: q }, "@/lib/session": session,
      "@/lib/db/organizations": organizations, "./model": {}, "@/lib/website-templates": {},
      "@/lib/subdomain": subdomains, "./rename": rename, "@/lib/security/auth-rate-limit": {},
    });
    const effects = { persisted: 0, released: 0, invalidated: [], beforePersist: null };
    class StorageUploadError extends Error {}
    const actions = load("src/lib/actions/business-actions.ts", {
      "@/lib/db/organizations": organizations, "@/lib/session": session, "@/lib/websites/service": websites,
      "@/lib/blob": {
        StorageUploadError,
        persistImage: async value => {
          effects.persisted += 1;
          if (effects.beforePersist) { const run = effects.beforePersist; effects.beforePersist = null; await run(); }
          return value;
        },
        releaseImage: async () => { effects.released += 1; },
      },
      "next/cache": { revalidatePath: (...args) => effects.invalidated.push(args) },
    });
    const changeAddress = (next, previous = subdomain) => rename.renameWebsiteAddress(q, {
      organizationId, siteId: "primary", actorId: userId, previousSubdomain: previous, subdomain: next,
    });
    const profile = async () => (await q("SELECT * FROM business_profiles WHERE organization_id=$1", [organizationId]))[0];
    return { db, q, organizations, actions, effects, changeAddress, profile };
  } catch (error) { await db.close(); throw error; }
}

const template = (revision = 0, published = false) => ({
  organizationId, templateId: "law-firm", document: templateDraft("law-firm", "Existing business"), revision, published,
});

test("legacy settings cannot rename addresses or bypass active website management roles", async () => {
  const f = await fixture();
  try {
    const requested = await f.actions.updateWebsiteSettingsAction(settings("other-address"));
    assert.equal(requested.ok, false);
    assert.match(requested.error, /Change address/);
    assert.equal(f.effects.persisted, 0);
    assert.equal((await f.profile()).subdomain, "original");

    const previousConsoleError = console.error;
    try {
      console.error = () => {};
      for (const [role, active] of [["staff", true], ["owner", false]]) {
        await f.q("UPDATE organization_members SET role=$1,active=$2", [role, active]);
        const denied = await f.actions.updateWebsiteSettingsAction(settings("original"));
        assert.equal(denied.ok, false);
        assert.equal(f.effects.persisted, 0);
      }
    } finally { console.error = previousConsoleError; }
    await f.q("UPDATE organization_members SET role='manager',active=true");
    assert.equal((await f.actions.updateWebsiteSettingsAction(settings("original"))).ok, true);
    assert.equal((await f.profile()).tagline, "Saved business tagline");
  } finally { await f.db.close(); }
});

test("unchanged legacy DNS addresses over 30 characters can still save settings and publish", async () => {
  const f = await fixture(legacyAddress);
  try {
    assert.ok(legacyAddress.length > 30);
    const result = await f.actions.updateWebsiteSettingsAction(settings(legacyAddress, true));
    assert.equal(result.ok, true);
    assert.equal(result.data.subdomain, legacyAddress);
    assert.equal(result.data.published, true);
    assert.equal((await f.q("SELECT subdomain FROM website_subdomains WHERE NOT is_alias"))[0].subdomain, legacyAddress);
    const saved = await saveTemplateDocument(f.q, template(0, true));
    assert.equal(saved.subdomain, legacyAddress);
    assert.equal(saved.published, true);
  } finally { await f.db.close(); }
});

test("blank primary profiles can save drafts but cannot publish through either legacy settings or the shared store", async () => {
  const f = await fixture("");
  try {
    const draft = await saveTemplateDocument(f.q, template());
    assert.equal(draft.website_revision, 1);
    assert.equal(draft.published, false);
    await assert.rejects(saveTemplateDocument(f.q, template(1, true)), /website changed/);
    const publish = await f.actions.updateWebsiteSettingsAction(settings("", true));
    assert.equal(publish.ok, false);
    assert.match(publish.error, /Choose a free website address/);
    assert.equal(f.effects.persisted, 0);
    assert.equal((await f.actions.updateWebsiteSettingsAction(settings(""))).ok, true);
    assert.equal((await f.profile()).published, false);
    assert.equal((await f.profile()).website_revision, 1);
    assert.equal((await f.q("SELECT * FROM website_subdomains")).length, 0);
  } finally { await f.db.close(); }
});

test("settings saved during a confirmed rename cannot restore the stale address or overwrite content", async () => {
  const f = await fixture();
  try {
    f.effects.beforePersist = () => f.changeAddress("new-address");
    const result = await f.actions.updateWebsiteSettingsAction(settings("original", true));
    assert.equal(result.ok, false);
    assert.match(result.error, /address changed/);
    const row = await f.profile();
    assert.equal(row.subdomain, "new-address");
    assert.equal(row.tagline, "Original tagline");
    assert.equal(row.published, false);
    assert.equal(row.website_revision, 1);
    assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain='original'"))[0].is_alias, true);
    assert.equal(f.effects.invalidated.length, 0);
  } finally { await f.db.close(); }
});

test("a primary rename invalidates an older template editor revision and the current reservation can publish", async () => {
  const f = await fixture();
  try {
    const stale = template(0);
    await f.changeAddress("new-address");
    await assert.rejects(saveTemplateDocument(f.q, stale), /website changed/);
    assert.deepEqual((await f.profile()).website_document, {});
    const saved = await saveTemplateDocument(f.q, template(1, true));
    assert.equal(saved.website_revision, 2);
    assert.equal(saved.subdomain, "new-address");
    assert.equal(saved.published, true);
  } finally { await f.db.close(); }
});

test("publishing requires the current reservation owned by the profile, rather than an alias or another organization", async () => {
  const f = await fixture();
  try {
    await f.q("UPDATE website_subdomains SET is_alias=true WHERE subdomain='original'");
    await assert.rejects(saveTemplateDocument(f.q, template(0, true)), /website changed/);
    const denied = await f.actions.updateWebsiteSettingsAction(settings("original", true));
    assert.equal(denied.ok, false);
    assert.equal((await f.profile()).published, false);
    const otherOrganization = "10000000-0000-4000-8000-000000000003";
    await f.q("INSERT INTO organizations VALUES($1,'Another business','another-business')", [otherOrganization]);
    await f.q("UPDATE website_subdomains SET is_alias=false,organization_id=$1 WHERE subdomain='original'", [otherOrganization]);
    await assert.rejects(saveTemplateDocument(f.q, template(0, true)), /website changed/);
    assert.equal((await f.actions.updateWebsiteSettingsAction(settings("original", true))).ok, false);
    await f.q("UPDATE website_subdomains SET organization_id=$1 WHERE subdomain='original'", [organizationId]);
    assert.equal((await saveTemplateDocument(f.q, template(0, true))).published, true);
  } finally { await f.db.close(); }
});
