import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { load } from "./fixtures/lifecycle-db.mjs";
import * as templates from "../src/lib/website-templates.ts";
import * as subdomains from "../src/lib/subdomain.ts";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const support = "33333333-3333-4333-8333-333333333333";
const hash = value => createHash("sha256").update(value).digest("hex");
const migration = name => readFileSync(new URL("../migrations/" + name, import.meta.url), "utf8");
const persistMigration = () => migration("087_persistent_client_previews.sql");
const model = () => load("src/lib/client-websites/model.ts", {
  "@/lib/website-templates": templates,
  "@/lib/subdomain": subdomains,
});
const input = {
  businessName: "Cedar Preview Clinic", ownerName: "Private Account Owner",
  email: "private-owner@example.test", phone: "+2348000000000",
  businessType: "aesthetics", subdomain: "cedar-preview", templateId: "aurelia-med-spa",
  businessEmail: "hello@cedar.example.test", address: "Public business address",
};

async function fixture({ legacy = false, complete = false } = {}) {
  const db = new PGlite();
  const q = async (sql, params = []) => (await db.query(sql, params)).rows;
  if (complete) {
    for (const name of readdirSync(new URL("../migrations/", import.meta.url)).filter(name => name.endsWith(".sql")).sort())
      await db.exec(migration(name).replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/g, ""));
    await q(`INSERT INTO admin_users(id,name,email,password_hash,role) VALUES
      ($1,'Owner','preview-owner@example.test','test','owner'),
      ($2,'Other owner','other-preview@example.test','test','owner'),
      ($3,'Support','support-preview@example.test','test','support')`, [owner, other, support]);
  } else {
    await db.exec(`CREATE TABLE admin_users(id uuid PRIMARY KEY,role text,disabled_at timestamptz,staff_revoked_at timestamptz);
      CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,email text UNIQUE,password_hash text,phone text,avatar_url text);
      CREATE TABLE organizations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,slug text UNIQUE);
      CREATE TABLE business_profiles(organization_id uuid PRIMARY KEY REFERENCES organizations(id),business_type text,display_name text,subdomain text NOT NULL UNIQUE,phone text,email text DEFAULT '',address text DEFAULT '',city text DEFAULT '',state text DEFAULT '',logo_url text,website_template_id text DEFAULT '',website_document jsonb DEFAULT '{}',website_revision integer DEFAULT 0,published boolean DEFAULT false,theme_color text DEFAULT '#000000');
      CREATE TABLE organization_members(id uuid DEFAULT gen_random_uuid(),organization_id uuid REFERENCES organizations(id),user_id uuid REFERENCES users(id),name text,email text,role text,title text,active boolean);
      CREATE TABLE infrastructure_accounts(id uuid DEFAULT gen_random_uuid(),organization_id uuid REFERENCES organizations(id),renewal_date timestamptz);
      CREATE TABLE distribution_audit(id uuid DEFAULT gen_random_uuid(),actor_id text,event text,detail jsonb,created_at timestamptz DEFAULT now());
      CREATE TABLE website_metric_events(organization_id uuid,created_at timestamptz DEFAULT now());`);
    await q("INSERT INTO admin_users(id,role) VALUES($1,'owner'),($2,'owner'),($3,'support')", [owner, other, support]);
    await db.exec(migration("073_multiple_websites.sql"));
    await db.exec(migration("082_client_website_drafts.sql"));
    await db.exec(migration("086_professional_subdomains.sql"));
    if (!legacy) await db.exec(persistMigration());
  }
  const m = model();
  const store = load("src/lib/client-websites/store.ts", { "./model": m, "@/lib/website-templates": templates });
  const allocation = load("src/lib/subdomain-allocation.ts", { "server-only": {}, "@/lib/subdomain": subdomains });
  const claim = load("src/lib/client-websites/claim.ts", { "./model": m, "@/lib/subdomain": subdomains, "@/lib/subdomain-allocation": allocation });
  const permission = { actor: owner, role: "owner", limited: false };
  const rateCalls = [];
  const reloadService = () => load("src/lib/client-websites/service.ts", {
    "server-only": {}, "@/lib/custom/service": { query: q },
    "@/lib/admin-session": { requireAdminCapability: async capability => {
      assert.equal(capability, "manage_client_websites");
      if (permission.role !== "owner") throw Error("Only the platform owner can prepare client websites.");
      return { id: permission.actor, role: permission.role };
    } },
    "@/lib/security/auth-rate-limit": { authRateLimit: async (...args) => { rateCalls.push(args); if (permission.limited) throw Error("Too many requests. Please try again shortly."); } },
    "next/headers": { headers: async () => new Headers({ "x-real-ip": "192.0.2.17" }) },
    "@/lib/session": { getSession: async () => null, startSession: async () => {} },
    "@/lib/db/auth": { hashPassword: async () => "test", validNewPassword: () => true },
    "@/lib/website-templates": templates,
    "@/lib/websites/model": load("src/lib/websites/model.ts", { "@/lib/subdomain": subdomains }),
    "@/lib/subdomain": subdomains, "./model": m, "./store": store, "./claim": claim,
  });
  const created = async (patch = {}, actor = owner) => store.createDraft(q, actor, { ...input, ...patch });
  const row = async id => (await q("SELECT * FROM client_website_drafts WHERE id=$1", [id]))[0];
  return { db, q, model: m, store, claim, service: reloadService(), reloadService, permission, rateCalls, created, row };
}

test("expiration settings use an explicit clock, permanent NULL and validated future custom dates", () => {
  const m = model(), now = Date.parse("2026-12-20T12:00:00.000Z");
  assert.equal(m.previewExpiry(undefined, now), null);
  assert.equal(m.previewExpiry({ expiration: "never" }, now), null);
  for (const days of [7, 30, 60, 90]) {
    const expected = new Date(now + days * 86400000).toISOString();
    assert.equal(m.previewExpiry({ expiration: days + "d" }, now), expected);
  }
  const custom = "2027-03-02T09:30:00.000Z";
  assert.equal(m.previewExpiry({ expiration: "custom", expiresAt: custom }, now), custom);
  for (const value of [null, "never", { expiration: "tomorrow" }, { expiration: "custom" }, { expiration: "custom", expiresAt: "invalid" }, { expiration: "custom", expiresAt: "2026-12-19T12:00:00.000Z" }, { expiration: "custom", expiresAt: "2026-12-20T12:00:00.000Z" }])
    assert.throws(() => m.previewExpiry(value, now));
});

test("preview states use an explicit clock without treating an active link as a changed website stage", () => {
  const m = model(), now = Date.parse("2026-12-20T12:00:00.000Z");
  const draft = { state: "DRAFT", preview_hash: null, preview_revoked_at: null, preview_expires_at: null, preview_created_at: null };
  assert.equal(m.previewStatus(draft, now), "not_created");
  const permanent = { ...draft, preview_hash: "a".repeat(64) };
  assert.equal(m.previewStatus(permanent, now), "active");
  assert.equal(permanent.state, "DRAFT");
  assert.equal(m.previewStatus({ ...permanent, state: "INVITED" }, now), "active");
  assert.equal(m.previewStatus({ ...permanent, preview_expires_at: new Date(now + 1).toISOString() }, now), "active");
  assert.equal(m.previewStatus({ ...permanent, preview_expires_at: new Date(now).toISOString() }, now), "expired");
  assert.equal(m.previewStatus({ ...permanent, preview_revoked_at: new Date(now - 1).toISOString() }, now), "revoked");
  assert.equal(m.previewStatus({ ...draft, preview_created_at: new Date(now - 1).toISOString() }, now), "revoked");
  assert.equal(m.previewStatus({ ...permanent, state: "CLAIMED" }, now), "revoked");
});

test("migration preserves every legacy expiry and old-code access, initializes revoked state once, and replays safely", async () => {
  const f = await fixture({ legacy: true });
  try {
    const active = await f.created(), expired = await f.created({ businessName: "Expired" }), revoked = await f.created({ businessName: "Revoked" }), untouched = await f.created({ businessName: "Never shared" });
    await f.q("UPDATE client_website_drafts SET preview_hash=$2,preview_expires_at=now()+interval '7 days' WHERE id=$1", [active, hash("old-active")]);
    await f.q("UPDATE client_website_drafts SET preview_hash=$2,preview_expires_at=now()-interval '1 day' WHERE id=$1", [expired, hash("old-expired")]);
    const oldActiveExpiry = (await f.row(active)).preview_expires_at;
    const oldExpiry = (await f.row(expired)).preview_expires_at;
    await f.q("INSERT INTO distribution_audit(actor_id,event,detail) VALUES($1,'CLIENT_PREVIEW_REVOKED',jsonb_build_object('draft',$2::text))", [owner, revoked]);
    await f.db.exec(persistMigration());
    assert.equal((await f.row(active)).preview_hash, hash("old-active"));
    assert.equal((await f.row(active)).preview_expires_at.toISOString(), oldActiveExpiry.toISOString());
    assert.equal((await f.row(active)).preview_token, null);
    assert.equal((await f.row(expired)).preview_expires_at.toISOString(), oldExpiry.toISOString());
    assert.equal(await f.store.previewDraft(f.q, hash("old-expired")), null);
    assert.ok((await f.row(revoked)).preview_revoked_at);
    assert.equal((await f.row(revoked)).preview_hash, null);
    assert.equal((await f.row(untouched)).preview_revoked_at, null);
    assert.ok(await f.store.previewDraft(f.q, hash("old-active")));
    // Prebuild runs while the preceding release still serves traffic. Its
    // original SQL must continue admitting an already valid legacy link.
    assert.equal((await f.q("SELECT id FROM client_website_drafts WHERE id=$1 AND preview_hash=$2 AND preview_expires_at>now()", [active, hash("old-active")])).length, 1);
    await f.store.updatePreviewExpiration(f.q, owner, active, null, "never");
    assert.equal((await f.row(active)).preview_expires_at, null);
    assert.equal((await f.row(active)).preview_hash, hash("old-active"));
    await f.db.exec(persistMigration());
    assert.equal((await f.row(active)).preview_expires_at, null);
    const chosen = new Date(Date.now() + 7 * 86400000).toISOString();
    await f.store.updatePreviewExpiration(f.q, owner, active, chosen, "7d");
    await f.db.exec(migration("082_client_website_drafts.sql"));
    await f.db.exec(persistMigration());
    assert.equal((await f.row(active)).preview_expires_at.toISOString(), chosen);
    assert.equal((await f.row(active)).preview_expiration_mode, "7d");
    assert.equal((await f.row(expired)).preview_expires_at.toISOString(), oldExpiry.toISOString());
    assert.ok((await f.row(revoked)).preview_revoked_at);
    assert.equal((await f.row(untouched)).preview_hash, null);
  } finally { await f.db.close(); }
});

test("new preview URLs persist across repeated creation, saved edits and configuration reloads without publishing", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), before = await f.row(id);
    const first = await f.service.newPreview(id), token = new URL(first.url).pathname.split("/").at(-1);
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.notEqual(token, hash(token));
    assert.equal((await f.row(id)).preview_hash, hash(token));
    assert.equal((await f.row(id)).preview_token, token);
    assert.equal((await f.row(id)).preview_expires_at, null);
    assert.equal((await f.row(id)).revision, before.revision);
    assert.equal((await f.row(id)).state, "DRAFT");
    const second = await f.service.newPreview(id);
    assert.equal(second.url, first.url);
    assert.equal((await f.reloadService().newPreview(id)).url, first.url);
    const doc = templates.templateDraft(input.templateId, input.businessName);
    doc.headline = "CURRENT SAVED CONTENT";
    await f.store.saveDraft(f.q, owner, id, 0, input, doc);
    assert.equal((await f.service.newPreview(id)).url, first.url);
    assert.equal((await f.service.publicPreview(token)).document.headline, "CURRENT SAVED CONTENT");
    assert.equal((await f.row(id)).preview_hash, hash(token));
    assert.equal((await f.q("SELECT count(*)::int n FROM users"))[0].n, 0);
    assert.equal((await f.q("SELECT count(*)::int n FROM business_websites"))[0].n, 0);
    assert.equal((await f.row(id)).owner_email, input.email);
  } finally { await f.db.close(); }
});

test("competing create requests converge on one stable preview URL rather than replacing one another", async () => {
  const f = await fixture();
  try {
    const id = await f.created();
    const results = await Promise.all(Array.from({ length: 4 }, () => f.service.newPreview(id)));
    assert.equal(new Set(results.map(result => result.url)).size, 1);
    const token = new URL(results[0].url).pathname.split("/").at(-1);
    assert.equal((await f.row(id)).preview_hash, hash(token));
    assert.equal((await f.row(id)).preview_token, token);
    assert.ok(await f.service.publicPreview(token));
    const created = await f.q("SELECT event FROM distribution_audit WHERE detail->>'draft'=$1 AND event='CLIENT_PREVIEW_CREATED'", [id]);
    assert.equal(created.length, 1);
  } finally { await f.db.close(); }
});

test("preset and custom expiration changes retain the same URL; legacy hash-only URLs remain valid", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), first = await f.service.newPreview(id);
    const token = new URL(first.url).pathname.split("/").at(-1);
    for (const days of [7, 30, 60, 90]) {
      await f.service.managePreview(id, "expiration", { expiration: days + "d" });
      const row = await f.row(id);
      assert.equal(row.preview_hash, hash(token));
      assert.equal(row.preview_token, token);
      const remaining = (row.preview_expires_at.getTime() - Date.now()) / 86400000;
      assert.ok(remaining > days - 0.01 && remaining <= days);
      assert.equal((await f.service.newPreview(id)).url, first.url);
      assert.equal((await f.row(id)).preview_expires_at.toISOString(), row.preview_expires_at.toISOString());
    }
    const custom = new Date(Date.now() + 120 * 86400000).toISOString();
    await f.service.managePreview(id, "expiration", { expiration: "custom", expiresAt: custom });
    assert.equal((await f.row(id)).preview_expires_at.toISOString(), custom);
    await f.service.managePreview(id, "expiration", { expiration: "never" });
    assert.equal((await f.row(id)).preview_expires_at, null);
    const legacy = await f.created({ businessName: "Legacy link" });
    const legacyToken = "d".repeat(64);
    await f.store.setPreview(f.q, owner, legacy, hash(legacyToken));
    await f.store.updatePreviewExpiration(f.q, owner, legacy, custom);
    assert.ok(await f.service.publicPreview(legacyToken));
    assert.equal((await f.row(legacy)).preview_hash, hash(legacyToken));
    assert.equal((await f.row(legacy)).preview_token, null);
    assert.equal((await f.service.newPreview(legacy)).url, null);
    await f.service.managePreview(legacy, "expiration", { expiration: "never" });
    assert.equal((await f.row(legacy)).preview_expires_at, null);
    assert.ok(await f.reloadService().publicPreview(legacyToken));
  } finally { await f.db.close(); }
});

test("revocation is immediate, explicit reactivation is audited, and rotating a compromised token closes the old URL", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), created = await f.service.newPreview(id), token = new URL(created.url).pathname.split("/").at(-1);
    await f.service.managePreview(id, "revoke");
    assert.equal(await f.service.publicPreview(token), null);
    assert.ok((await f.row(id)).preview_revoked_at);
    await assert.rejects(() => f.service.managePreview(id, "expiration", { expiration: "never" }));
    assert.equal(await f.service.publicPreview(token), null);
    await assert.rejects(() => f.service.newPreview(id));
    await f.service.managePreview(id, "reactivate", { expiration: "30d" });
    assert.ok(await f.service.publicPreview(token));
    assert.equal((await f.row(id)).preview_revoked_at, null);
    assert.equal((await f.row(id)).preview_hash, hash(token));
    const replacement = await f.service.managePreview(id, "rotate", { expiration: "never" });
    const replacementUrl = replacement.url || replacement.preview?.url;
    const newToken = new URL(replacementUrl).pathname.split("/").at(-1);
    assert.notEqual(newToken, token);
    assert.match(newToken, /^[a-f0-9]{64}$/);
    assert.equal(await f.service.publicPreview(token), null);
    assert.ok(await f.service.publicPreview(newToken));
    const audit = await f.q("SELECT event,detail FROM distribution_audit WHERE detail->>'draft'=$1", [id]);
    assert.ok(audit.some(row => /REVOKED/.test(row.event)));
    assert.ok(audit.some(row => /REACTIVATED/.test(row.event)));
    assert.ok(audit.some(row => /ROTATED|REGENERATED/.test(row.event)));
    assert.ok(!JSON.stringify(audit).includes(newToken));
    assert.ok(!JSON.stringify(audit).includes(token));
  } finally { await f.db.close(); }
});

test("revoking a finite legacy preview also closes access through the old release's expiry-only query", async () => {
  const f = await fixture({ legacy: true });
  try {
    const id = await f.created(), token = "c".repeat(64), tokenHash = hash(token);
    await f.q("UPDATE client_website_drafts SET preview_hash=$2,preview_expires_at=now()+interval '7 days' WHERE id=$1", [id, tokenHash]);
    const oldReleaseRead = () => f.q(`SELECT d.id FROM client_website_drafts d
      WHERE d.preview_hash=$1 AND d.preview_expires_at>now() AND d.state<>'CLAIMED'
      AND EXISTS(SELECT 1 FROM admin_users a WHERE a.id=d.created_by AND a.role='owner' AND a.disabled_at IS NULL AND a.staff_revoked_at IS NULL)`, [tokenHash]);
    assert.equal((await oldReleaseRead()).length, 1);
    await f.db.exec(persistMigration());
    assert.equal((await oldReleaseRead()).length, 1);
    assert.ok(await f.service.publicPreview(token));
    await f.service.managePreview(id, "revoke");
    const revoked = await f.row(id);
    assert.equal(revoked.preview_hash, tokenHash);
    assert.equal(revoked.preview_token, null);
    assert.ok(revoked.preview_revoked_at);
    assert.equal((await oldReleaseRead()).length, 0);
    assert.equal(await f.service.publicPreview(token), null);
    await f.service.managePreview(id, "reactivate", { expiration: "30d" });
    const restored = await f.row(id);
    assert.equal(restored.preview_hash, tokenHash);
    assert.equal(restored.preview_token, null);
    assert.equal(restored.preview_revoked_at, null);
    assert.ok(restored.preview_expires_at.getTime() > Date.now());
    assert.equal((await oldReleaseRead()).length, 1);
    assert.ok(await f.service.publicPreview(token));

    const permanentId = await f.created({ businessName: "Permanent after release" });
    const permanent = await f.service.newPreview(permanentId);
    const permanentToken = new URL(permanent.url).pathname.split("/").at(-1);
    assert.equal((await f.row(permanentId)).preview_expires_at, null);
    await f.service.managePreview(permanentId, "revoke");
    assert.equal((await f.row(permanentId)).preview_expires_at, null);
    assert.ok((await f.row(permanentId)).preview_revoked_at);
    assert.equal(await f.service.publicPreview(permanentToken), null);
  } finally { await f.db.close(); }
});

test("expired links require explicit restoration and never restore from ordinary settings or draft edits", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), first = await f.service.newPreview(id, { expiration: "7d" });
    const token = new URL(first.url).pathname.split("/").at(-1);
    await f.q("UPDATE client_website_drafts SET preview_expires_at=now()-interval '1 second' WHERE id=$1", [id]);
    assert.equal(await f.service.publicPreview(token), null);
    await assert.rejects(() => f.service.newPreview(id));
    await assert.rejects(() => f.service.managePreview(id, "expiration", { expiration: "never" }));
    await f.store.saveDraft(f.q, owner, id, 0, input, templates.templateDraft(input.templateId, input.businessName));
    assert.equal(await f.service.publicPreview(token), null);
    assert.equal((await f.row(id)).preview_hash, hash(token));
    await f.service.managePreview(id, "reactivate", { expiration: "never" });
    assert.ok(await f.service.publicPreview(token));
    assert.equal((await f.row(id)).preview_hash, hash(token));
    assert.equal((await f.row(id)).preview_expires_at, null);
  } finally { await f.db.close(); }
});

test("a competing expiration update cannot reopen a revoked preview", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), first = await f.service.newPreview(id);
    const token = new URL(first.url).pathname.split("/").at(-1);
    const results = await Promise.allSettled([
      f.service.managePreview(id, "revoke"),
      f.service.managePreview(id, "expiration", { expiration: "never" }),
    ]);
    assert.equal(results[0].status, "fulfilled");
    assert.ok((await f.row(id)).preview_revoked_at);
    assert.equal((await f.row(id)).preview_hash, hash(token));
    assert.equal(await f.service.publicPreview(token), null);
  } finally { await f.db.close(); }
});

test("preview administration leaves the invitation and website handover stage independent", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), first = await f.service.newPreview(id);
    const token = new URL(first.url).pathname.split("/").at(-1), inviteHash = hash("independent-invitation");
    await f.store.prepareInvitation(f.q, owner, id, 0, inviteHash);
    await f.store.invitationDelivery(f.q, owner, id, inviteHash, "ACCEPTED");
    const before = await f.row(id);
    await f.service.managePreview(id, "expiration", { expiration: "60d" });
    await f.service.managePreview(id, "revoke");
    assert.equal(await f.service.publicPreview(token), null);
    await f.service.managePreview(id, "reactivate", { expiration: "never" });
    const after = await f.row(id);
    assert.ok(await f.service.publicPreview(token));
    assert.equal(after.state, "INVITED");
    assert.equal(after.revision, before.revision);
    assert.equal(after.invite_hash, before.invite_hash);
    assert.equal(after.invite_expires_at.toISOString(), before.invite_expires_at.toISOString());
    assert.equal(after.invite_delivery, before.invite_delivery);
    assert.equal(after.organization_id, null);
    assert.equal(after.site_id, null);
  } finally { await f.db.close(); }
});

test("every mutation binds current creator authority and rate limits before modifying preview access", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), original = await f.service.newPreview(id);
    const initial = await f.row(id);
    for (const actor of [other, support]) {
      for (const op of [
        () => f.store.ownerPreview(f.q, actor, id),
        () => f.store.createPreview(f.q, actor, id, hash("foreign"), "e".repeat(64), null),
        () => f.store.updatePreviewExpiration(f.q, actor, id, null),
        () => f.store.revokePreview(f.q, actor, id),
        () => f.store.reactivatePreview(f.q, actor, id, null),
        () => f.store.rotatePreview(f.q, actor, id, hash("bad"), "b".repeat(64), null),
      ]) await assert.rejects(op);
    }
    assert.equal((await f.row(id)).preview_hash, initial.preview_hash);
    f.permission.actor = other;
    await assert.rejects(() => f.service.newPreview(id));
    await assert.rejects(() => f.service.managePreview(id, "expiration", { expiration: "never" }));
    f.permission.actor = owner;
    f.permission.role = "support";
    await assert.rejects(() => f.service.newPreview(id));
    await assert.rejects(() => f.service.managePreview(id, "rotate", { expiration: "never" }));
    f.permission.role = "owner";
    f.permission.limited = true;
    await assert.rejects(() => f.service.managePreview(id, "revoke"), /Too many requests/);
    assert.equal((await f.row(id)).preview_hash, initial.preview_hash);
    assert.equal((await f.row(id)).preview_revoked_at, null);
    f.permission.limited = false;
    await f.q("UPDATE admin_users SET disabled_at=now() WHERE id=$1", [owner]);
    await assert.rejects(() => f.store.revokePreview(f.q, owner, id));
    assert.equal(await f.store.previewDraft(f.q, initial.preview_hash), null);
    await f.q("UPDATE admin_users SET disabled_at=NULL,staff_revoked_at=now() WHERE id=$1", [owner]);
    await assert.rejects(() => f.store.revokePreview(f.q, owner, id));
    assert.equal(await f.store.previewDraft(f.q, initial.preview_hash), null);
    assert.equal(original.url.endsWith(initial.preview_token), true);
  } finally { await f.db.close(); }
});

test("public reads expose only saved website fields and record access coarsely without leaking bearer tokens", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), first = await f.service.newPreview(id), token = new URL(first.url).pathname.split("/").at(-1);
    const publicValue = await f.service.publicPreview(token);
    assert.deepEqual(Object.keys(publicValue).sort(), ["document", "name", "templateId"]);
    assert.equal(publicValue.name, input.businessName);
    assert.equal(JSON.stringify(publicValue).includes(input.email), false);
    assert.equal(publicValue.document.contactDetails.email, input.businessEmail);
    const accessed = await f.row(id);
    assert.ok(accessed.preview_last_accessed_at || accessed.last_accessed_at);
    const accessCount = accessed.preview_access_count;
    await f.service.publicPreview(token);
    assert.equal((await f.row(id)).preview_access_count, accessCount);
    const accessColumn = accessed.preview_last_accessed_at ? "preview_last_accessed_at" : "last_accessed_at";
    await f.q(`UPDATE client_website_drafts SET ${accessColumn}=now()-interval '16 minutes' WHERE id=$1`, [id]);
    await f.service.publicPreview(token);
    assert.equal(Number((await f.row(id)).preview_access_count), Number(accessCount) + 1);
    assert.equal(await f.service.publicPreview("invalid"), null);
    assert.equal(await f.service.publicPreview("f".repeat(64)), null);
    assert.ok(!JSON.stringify(await f.q("SELECT * FROM distribution_audit")).includes(token));
    assert.ok(f.rateCalls.length > 0);
  } finally { await f.db.close(); }
});

test("public preview reads apply the bounded IP limit before database access and fail closed when exhausted", async () => {
  const f = await fixture();
  try {
    const id = await f.created(), first = await f.service.newPreview(id);
    const token = new URL(first.url).pathname.split("/").at(-1), ip = "192.0.2.17";
    const shown = await f.service.publicPreview(token, ip);
    assert.equal(shown.name, input.businessName);
    assert.deepEqual(f.rateCalls.at(-1), [ip, "client-website-preview-read", 120, 60]);
    const count = (await f.row(id)).preview_access_count;
    f.permission.limited = true;
    assert.equal(await f.service.publicPreview(token, ip), null);
    assert.equal((await f.row(id)).preview_access_count, count);
    const calls = f.rateCalls.length;
    assert.equal(await f.service.publicPreview("not-a-preview-capability", ip), null);
    assert.equal(f.rateCalls.length, calls);
    const audit = JSON.stringify(await f.q("SELECT event,detail FROM distribution_audit"));
    assert.equal(audit.includes(token), false);
    assert.equal(audit.includes(ip), false);
  } finally { await f.db.close(); }
});

test("handover closes preview capability while retaining the same project content and customer website", async () => {
  const f = await fixture({ complete: true });
  try {
    const id = await f.created(), first = await f.service.newPreview(id), token = new URL(first.url).pathname.split("/").at(-1);
    const original = await f.row(id);
    const invite = hash("handover-private-invitation");
    await f.store.prepareInvitation(f.q, owner, id, 0, invite);
    await f.store.invitationDelivery(f.q, owner, id, invite, "ACCEPTED");
    const accepted = await f.claim.claimWebsite(f.q, { hash: invite, revision: 0, subdomain: "cedar-preview", siteId: randomUUID(), userId: randomUUID(), organizationId: randomUUID(), passwordHash: "test-only-password" });
    assert.equal((await f.row(id)).state, "CLAIMED");
    assert.equal((await f.row(id)).preview_hash, null);
    assert.equal((await f.row(id)).preview_token, null);
    assert.equal(await f.service.publicPreview(token), null);
    await assert.rejects(() => f.service.newPreview(id));
    await assert.rejects(() => f.service.managePreview(id, "reactivate", { expiration: "never" }));
    await assert.rejects(() => f.service.managePreview(id, "rotate", { expiration: "never" }));
    const website = (await f.q("SELECT * FROM business_websites WHERE id=$1", [accepted.siteId]))[0];
    assert.equal(website.organization_id, accepted.organizationId);
    assert.deepEqual(website.document, original.document);
    assert.equal(website.published, false);
    assert.equal((await f.row(id)).id, id);
    await f.q("UPDATE business_websites SET published=true WHERE id=$1", [accepted.siteId]);
    await f.service.managePreview(id, "revoke");
    assert.equal(await f.service.publicPreview(token), null);
    const live = (await f.q("SELECT * FROM business_websites WHERE id=$1", [accepted.siteId]))[0];
    assert.equal(live.published, true);
    assert.equal(live.organization_id, accepted.organizationId);
    assert.deepEqual(live.document, original.document);
    await f.db.exec(persistMigration());
    assert.equal((await f.row(id)).preview_hash, null);
    const replayed = (await f.q("SELECT * FROM business_websites WHERE id=$1", [accepted.siteId]))[0];
    assert.equal(replayed.id, accepted.siteId);
    assert.equal(replayed.published, true);
  } finally { await f.db.close(); }
});
