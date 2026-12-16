import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import { createHash, randomUUID } from "node:crypto";
import * as templates from "../src/lib/website-templates.ts";
import * as subdomain from "../src/lib/subdomain.ts";
const require = createRequire(import.meta.url);
function load(path, dependencies = {}) {
  const mod = { exports: {} };
  const code = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    },
  ).outputText;
  new Function("require", "module", "exports", code)(
    (name) => (name in dependencies ? dependencies[name] : require(name)),
    mod,
    mod.exports,
  );
  return mod.exports;
}
const model = load("../src/lib/client-websites/model.ts", {
  "@/lib/website-templates": templates,
  "@/lib/subdomain": subdomain,
});
const store = load("../src/lib/client-websites/store.ts", {
  "./model": model,
  "@/lib/website-templates": templates,
});
const allocation = load("../src/lib/subdomain-allocation.ts", {
  "server-only": {},
  "@/lib/subdomain": subdomain,
});
const claim = load("../src/lib/client-websites/claim.ts", {
  "./model": model,
  "@/lib/subdomain": subdomain,
  "@/lib/subdomain-allocation": allocation,
});
const permissions = load("../src/lib/admin-permissions.ts");
const intent = load("../src/lib/product-intent.ts");
const actor = "10000000-0000-4000-8000-000000000001",
  other = "10000000-0000-4000-8000-000000000002",
  support = "10000000-0000-4000-8000-000000000003";
const existingUser = "10000000-0000-4000-8000-000000000010",
  existingOrg = "10000000-0000-4000-8000-000000000011",
  foreignOrg = "10000000-0000-4000-8000-000000000012";
const input = {
  businessName: "Client Example",
  ownerName: "Client Owner",
  email: "client@example.test",
  phone: "+234 800 000 0000",
  businessType: "general",
  subdomain: "client-example",
  templateId: "law-firm",
};
const hash = (text) => createHash("sha256").update(text).digest("hex");
async function fixture() {
  const db = new PGlite();
  await db.exec(`CREATE TABLE admin_users(id uuid PRIMARY KEY,role text,disabled_at timestamptz,staff_revoked_at timestamptz);
  INSERT INTO admin_users(id,role) VALUES('${actor}','owner'),('${other}','owner'),('${support}','support');
  CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,email text UNIQUE,password_hash text,phone text,avatar_url text);
  CREATE TABLE organizations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,slug text UNIQUE);
  CREATE TABLE business_profiles(organization_id uuid PRIMARY KEY REFERENCES organizations(id),business_type text,display_name text,subdomain text NOT NULL,phone text,email text DEFAULT '',address text DEFAULT '',city text DEFAULT '',state text DEFAULT '',logo_url text,website_template_id text DEFAULT '',website_document jsonb DEFAULT '{}',website_revision int DEFAULT 0,published boolean DEFAULT false,theme_color text DEFAULT '#000000');
  CREATE UNIQUE INDEX business_profiles_subdomain_key ON business_profiles(subdomain) WHERE subdomain<>'';
  CREATE TABLE organization_members(id uuid DEFAULT gen_random_uuid(),organization_id uuid REFERENCES organizations(id),user_id uuid REFERENCES users(id),name text,email text,role text,title text,active boolean);
  CREATE TABLE infrastructure_accounts(id uuid DEFAULT gen_random_uuid(),organization_id uuid REFERENCES organizations(id),renewal_date timestamptz);
  CREATE TABLE website_metric_events(organization_id uuid,created_at timestamptz DEFAULT now());
  CREATE TABLE distribution_audit(id uuid DEFAULT gen_random_uuid(),actor_id text,event text,detail jsonb,created_at timestamptz DEFAULT now());
  INSERT INTO users(id,name,email,password_hash) VALUES('${existingUser}','Existing Owner','existing@example.test','KEEP-PASSWORD');
  INSERT INTO organizations(id,name,slug) VALUES('${existingOrg}','Existing Business','existing-business'),('${foreignOrg}','Another Business','another-business');
  INSERT INTO business_profiles(organization_id,business_type,display_name,subdomain,website_document,published) VALUES('${existingOrg}','general','Existing Business','already-taken','{"headline":"KEEP EXISTING CONTENT"}',true);
  INSERT INTO organization_members(organization_id,user_id,name,email,role,title,active) VALUES('${existingOrg}','${existingUser}','Existing Owner','existing@example.test','owner','Owner',true);`);
  await db.exec(
    readFileSync(
      new URL("../migrations/073_multiple_websites.sql", import.meta.url),
      "utf8",
    ),
  );
  const migration = readFileSync(
    new URL("../migrations/082_client_website_drafts.sql", import.meta.url),
    "utf8",
  );
  await db.exec(migration);
  await db.exec(migration);
  await db.exec(readFileSync(new URL("../migrations/087_persistent_client_previews.sql", import.meta.url), "utf8"));
  const q = async (sql, params = []) => (await db.query(sql, params)).rows;
  return { db, q };
}
async function prepared(q, patch = {}, delivery = "ACCEPTED") {
  const id = await store.createDraft(q, actor, { ...input, ...patch });
  const tokenHash = hash(id + "invitation");
  await store.prepareInvitation(q, actor, id, 0, tokenHash);
  await store.invitationDelivery(q, actor, id, tokenHash, delivery);
  return { id, tokenHash };
}
const counts = async (q) =>
  (
    await q(
      "SELECT (SELECT count(*) FROM users)::int users,(SELECT count(*) FROM organizations)::int orgs,(SELECT count(*) FROM business_websites)::int sites,(SELECT count(*) FROM infrastructure_accounts)::int infra",
    )
  )[0];
const newClaim = (tokenHash) => ({
  hash: tokenHash,
  revision: 0,
  subdomain: "client-example",
  siteId: randomUUID(),
  userId: randomUUID(),
  organizationId: randomUUID(),
  passwordHash: "TEST-PASSWORD-HASH",
});

test("progress counts cover every owner draft, reflect saved changes and live publishing, and keep filters and tenants isolated", async () => {
  const {db,q} = await fixture();
  try {
    const seed = await store.createDraft(q, actor, input);
    await q(`INSERT INTO client_website_drafts(created_by,business_name,owner_name,owner_email,preferred_subdomain,template_id,document)
      SELECT created_by,'Counted client '||n,owner_name,owner_email,preferred_subdomain,template_id,document FROM client_website_drafts CROSS JOIN generate_series(1,27) n WHERE id=$1`, [seed]);
    await store.createDraft(q, other, {...input,businessName:'Another owner’s private client'});
    const pending=(await q(`SELECT id FROM client_website_drafts WHERE created_by=$1 AND id<>$2 ORDER BY id LIMIT 1`,[actor,seed]))[0].id;
    await store.setPreview(q,actor,seed,hash('counted-preview'));
    await store.prepareInvitation(q,actor,pending,0,hash('counted-invitation'));
    await store.invitationDelivery(q,actor,pending,hash('counted-invitation'),'UNKNOWN');
    const handed=await prepared(q,{email:'handed@example.test',subdomain:'handed-client'});
    const first=await claim.claimWebsite(q,{...newClaim(handed.tokenHash),subdomain:'handed-client'});
    const live=await prepared(q,{email:'published@example.test',subdomain:'published-client'});
    const second=await claim.claimWebsite(q,{...newClaim(live.tokenHash),subdomain:'published-client'});
    await q('UPDATE business_websites SET published=true WHERE id=$1',[second.siteId]);
    assert.deepEqual(await store.draftProgressCounts(q,actor),{total:30,draft:26,preview:1,invited:1,handed_over:1,published:1,attention:1});
    const page=await store.listDrafts(q,actor,0,'draft');assert.equal(page.drafts.length,25);assert.equal(page.hasMore,true);
    assert.equal((await store.listDrafts(q,actor,1,'draft')).drafts.length,1);
    assert.equal((await store.listDrafts(q,actor,0,'preview')).drafts[0].id,seed);
    assert.equal((await store.listDrafts(q,actor,0,'attention')).drafts[0].id,pending);
    assert.equal(model.websiteProgress((await store.listDrafts(q,actor,0,'published')).drafts[0]),'published');
    await q('UPDATE client_website_drafts SET preview_expires_at=now()-interval \'1 minute\' WHERE id=$1',[seed]);
    assert.equal((await store.draftProgressCounts(q,actor)).preview,0);
    assert.equal((await store.draftProgressCounts(q,actor)).attention,2);
    // A corrupt cross-tenant site reference must never count another tenant’s published site.
    await q('UPDATE client_website_drafts SET site_id=$2 WHERE id=$1',[handed.id,second.siteId]);
    assert.equal((await store.draftProgressCounts(q,actor)).published,1);
    assert.equal((await store.ownerDraft(q,actor,handed.id)).site_published,false);
    assert.equal((await q('SELECT published FROM business_websites WHERE id=$1',[first.siteId]))[0].published,false);
    assert.equal((await store.draftProgressCounts(q,other)).total,1);
    assert.equal((await store.draftProgressCounts(q,support)).total,0);
    await q('UPDATE admin_users SET disabled_at=now() WHERE id=$1',[actor]);
    assert.equal((await store.draftProgressCounts(q,actor)).total,0);
    assert.deepEqual((await store.listDrafts(q,actor)).drafts,[]);
  } finally { await db.close(); }
});

test("handover works against the complete existing migration schema, including the shared address registry", async () => {
  const db = new PGlite();
  try {
    const migrations = new URL("../migrations/", import.meta.url);
    for (const filename of readdirSync(migrations)
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      await db.exec(
        readFileSync(new URL(filename, migrations), "utf8").replace(
          /CREATE EXTENSION IF NOT EXISTS pgcrypto;/g,
          "",
        ),
      );
    }
    const q = async (sql, params = []) => (await db.query(sql, params)).rows;
    await q(
      "INSERT INTO admin_users(id,name,email,password_hash,role) VALUES($1,'Owner','owner@example.test','test-only','owner')",
      [actor],
    );
    const { id, tokenHash } = await prepared(q);
    const expected = newClaim(tokenHash);
    const accepted = await claim.claimWebsite(q, expected);
    assert.equal(accepted.siteId, expected.siteId);
    const site = (
      await q(
        "SELECT w.*,p.display_name FROM business_websites w JOIN business_profiles p ON p.organization_id=w.organization_id WHERE w.id=$1",
        [accepted.siteId],
      )
    )[0];
    assert.equal(site.published, false);
    assert.equal(site.template_id, input.templateId);
    assert.equal(site.document.brandName, input.businessName);
    assert.equal(site.display_name, input.businessName);
    assert.equal(
      Number(
        (
          await q(
            "SELECT count(*) AS count FROM website_plan_subscriptions WHERE organization_id=$1",
            [accepted.organizationId],
          )
        )[0].count,
      ),
      0,
    );
    const address = (
      await q("SELECT * FROM website_subdomains WHERE subdomain=$1", [
        input.subdomain,
      ])
    )[0];
    assert.equal(address.site_id, accepted.siteId);
    assert.equal(address.organization_id, accepted.organizationId);
    const account = (await q(
      "SELECT o.slug,p.subdomain,p.published FROM organizations o JOIN business_profiles p ON p.organization_id=o.id WHERE o.id=$1",
      [accepted.organizationId],
    ))[0];
    assert.equal(account.slug, "clientexample");
    assert.equal(account.subdomain, "");
    assert.equal(account.published, false);
    assert.equal((await q("SELECT * FROM website_subdomains WHERE organization_id=$1", [accepted.organizationId])).length, 1);
    assert.equal((await store.ownerDraft(q, actor, id)).state, "CLAIMED");
    assert.equal(
      Number((await q("SELECT count(*) AS count FROM sessions"))[0].count),
      0,
    );
  } finally {
    await db.close();
  }
});

test("only the owner receives the client website workspace; invitation login carries only a bounded token", async () => {
  for (const role of [
    "owner",
    "support",
    "executive_associate",
    "editor",
    "analyst",
    "growth_gaming_lead",
    "affiliate_manager",
    "writer",
  ])
    assert.equal(
      permissions.can(role, "manage_client_websites", {
        manage_client_websites: true,
      }),
      role === "owner",
      role,
    );
  let session = { id: actor, role: "owner", permissions: {} },
    reads = 0;
  const guard = load("../src/lib/admin-page-guard.ts", {
    "server-only": {},
    "next/navigation": {
      redirect: (path) => {
        throw Error("Redirect: " + path);
      },
    },
    "./admin-session": {
      getAdminSession: async () => {
        reads++;
        return session;
      },
    },
    "./admin-permissions": permissions,
  }).guardAdminPage;
  assert.equal(await guard("manage_client_websites"), session);
  assert.equal(
    reads,
    1,
    "the page reuses its guarded identity without another session read",
  );
  session = {
    id: support,
    role: "support",
    permissions: { manage_client_websites: true },
  };
  await assert.rejects(guard("manage_client_websites"), /Redirect:/);
  session = null;
  await assert.rejects(
    guard("manage_client_websites"),
    /Redirect: \/admin\/login/,
  );
  const token = "a".repeat(64),
    p = new URLSearchParams({ next: "website-invite", invite: token });
  assert.equal(intent.emailIntent(p), "?next=website-invite&invite=" + token);
  assert.equal(
    intent.emailDestination(p),
    "/website-invitation?token=" + token,
  );
  for (const bad of [
    "https://evil.test",
    "",
    "x".repeat(65),
    token + "?next=https://evil.test",
  ])
    assert.equal(
      intent.emailDestination(
        new URLSearchParams({ next: "website-invite", invite: bad }),
      ),
      null,
    );
});

test("retired sales routes authenticate and redirect to a permitted workspace without reading archived leads", async () => {
  let session=null;
  const navigation={redirect:href=>{throw Error('redirect:'+href);}};
  const guard=load('../src/lib/admin-page-guard.ts',{
    'server-only':{},'next/navigation':navigation,
    './admin-session':{getAdminSession:async()=>session},'./admin-permissions':permissions,
  });
  for(const route of ['prospects/page.tsx','prospects/outreach/page.tsx']){
    const page=load('../src/app/admin/(command)/'+route,{'next/navigation':navigation,'@/lib/admin-page-guard':guard}).default;
    for(const [role,expected] of [[null,'/admin/login'],['owner','/admin/client-websites'],['support','/admin/support'],['executive_associate','/admin/support']]){
      session=role?{id:actor,role,permissions:{}}:null;
      await assert.rejects(()=>page({searchParams:Promise.resolve({view:'legacy'})}),error=>error.message==='redirect:'+expected);
    }
  }
});
test("draft validation bounds contact/content fields and retains exact template identifiers", () => {
  assert.equal(
    model.draftInput({ ...input, email: "CLIENT@EXAMPLE.TEST" }).email,
    input.email,
  );
  for (const patch of [
    { email: "bad" },
    { templateId: "missing" },
    { businessType: "made-up" },
    { businessName: "x".repeat(161) },
    { subdomain: "admin" },
    { email: "person@test.test\nBcc:other@test.test" },
  ])
    assert.throws(() => model.draftInput({ ...input, ...patch }));
  assert.throws(() => model.draftDocument({ intro: "x".repeat(250001) }));
  assert.equal(
    model.draftDocument(templates.templateDraft("law-firm", "Client Example"))
      .brandName,
    "Client Example",
  );
});
test("owner-scoped drafts have no customer account yet, reject stale saves and share only view-only saved content", async () => {
  const { db, q } = await fixture();
  try {
    const before = await counts(q),
      id = await store.createDraft(q, actor, input);
    assert.deepEqual(await counts(q), before);
    assert.equal((await store.listDrafts(q, other)).drafts.length, 0);
    await assert.rejects(() => store.ownerDraft(q, other, id), /unavailable/);
    await assert.rejects(
      () => store.createDraft(q, support, input),
      /Only the platform owner/,
    );
    const doc = {
      ...templates.templateDraft(input.templateId, input.businessName),
      headline: "APPROVED CONTENT",
    };
    await store.saveDraft(q, actor, id, 0, input, doc);
    await assert.rejects(
      () => store.saveDraft(q, actor, id, 0, input, doc),
      /draft changed/,
    );
    await store.setPreview(q, actor, id, hash("preview"));
    const preview = await store.previewDraft(q, hash("preview"));
    assert.equal(preview.document.headline, "APPROVED CONTENT");
    assert.equal("owner_email" in preview, false);
    assert.equal("invite_hash" in preview, false);
    assert.equal(await store.invitationDraft(q, hash("preview")), null);
    await store.setPreview(q, actor, id, null);
    assert.equal(await store.previewDraft(q, hash("preview")), null);
  } finally {
    await db.close();
  }
});
test("invitations freeze the saved version, distinguish failed and uncertain delivery, and can be revoked before acceptance", async () => {
  const { db, q } = await fixture();
  try {
    const id = await store.createDraft(q, actor, input),
      tokenHash = hash("invitation");
    await store.prepareInvitation(q, actor, id, 0, tokenHash);
    await assert.rejects(
      () => store.prepareInvitation(q, actor, id, 0, hash("duplicate")),
      /active invitation/,
    );
    await assert.rejects(
      () =>
        store.saveDraft(
          q,
          actor,
          id,
          0,
          input,
          templates.templateDraft(input.templateId),
        ),
      /active invitation/,
    );
    await store.invitationDelivery(q, actor, id, tokenHash, "FAILED");
    assert.equal((await store.ownerDraft(q, actor, id)).state, "DRAFT");
    assert.equal(await store.invitationDraft(q, tokenHash), null);
    await store.prepareInvitation(q, actor, id, 0, tokenHash);
    await store.invitationDelivery(q, actor, id, tokenHash, "UNKNOWN");
    assert.ok(await store.invitationDraft(q, tokenHash));
    assert.equal(await store.previewDraft(q, tokenHash), null);
    await store.revokeInvitation(q, actor, id);
    assert.equal(await store.invitationDraft(q, tokenHash), null);
    assert.equal((await store.ownerDraft(q, actor, id)).revision, 1);
  } finally {
    await db.close();
  }
});
test("new owner acceptance creates one ordinary tenant and one editable draft site atomically; duplicate claims cannot create more accounts", async () => {
  const { db, q } = await fixture();
  try {
    const { id, tokenHash } = await prepared(q, { businessEmail: "public@client.example.test", logoUrl: "https://client.example.test/logo.png", address: "12 Test Road", city: "Lagos", state: "Lagos State" }),
      before = await counts(q);
    await store.setPreview(q, actor, id, hash("view-before-handover"));
    const request = newClaim(tokenHash);
    const results = await Promise.allSettled([
      claim.claimWebsite(q, request),
      claim.claimWebsite(q, {
        ...request,
        siteId: randomUUID(),
        userId: randomUUID(),
        organizationId: randomUUID(),
      }),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const after = await counts(q);
    assert.deepEqual(after, {
      users: before.users + 1,
      orgs: before.orgs + 1,
      sites: before.sites + 1,
      infra: before.infra + 1,
    });
    const row = (
      await q("SELECT * FROM business_websites WHERE id=$1", [request.siteId])
    )[0];
    assert.equal(row.template_id, input.templateId);
    assert.equal(row.document.brandName, input.businessName);
    assert.equal(row.document.contactDetails.email, "public@client.example.test");
    assert.equal(row.document.contactDetails.address, "12 Test Road");
    assert.equal(row.document.logoUrl, "https://client.example.test/logo.png");
    assert.ok(!JSON.stringify(row.document).includes(input.email), "Private login email must not become public contact copy");
    const profile = (await q("SELECT email,address,city,state,logo_url FROM business_profiles WHERE organization_id=$1", [request.organizationId]))[0];
    assert.deepEqual(profile, { email: "public@client.example.test", address: "12 Test Road", city: "Lagos", state: "Lagos State", logo_url: "https://client.example.test/logo.png" });
    assert.equal(row.published, false);
    assert.equal(
      (
        await q(
          "SELECT role FROM organization_members WHERE organization_id=$1 AND user_id=$2",
          [request.organizationId, request.userId],
        )
      )[0].role,
      "owner",
    );
    assert.equal((await store.ownerDraft(q, actor, id)).state, "CLAIMED");
    assert.equal(
      await store.previewDraft(q, hash("view-before-handover")),
      null,
    );
    assert.equal(await store.invitationDraft(q, tokenHash), null);
    await assert.rejects(
      () => store.revokeInvitation(q, actor, id),
      /already accepted/,
    );
  } finally {
    await db.close();
  }
});
test("existing owner receives an additional site without changing credentials or overwriting a primary website", async () => {
  const { db, q } = await fixture();
  try {
    const { tokenHash } = await prepared(q, { email: "existing@example.test" }),
      before = await counts(q);
    const request = {
      ...newClaim(tokenHash),
      userId: existingUser,
      organizationId: existingOrg,
      passwordHash: null,
    };
    await claim.claimWebsite(q, request);
    const after = await counts(q);
    assert.deepEqual(after, { ...before, sites: before.sites + 1 });
    assert.equal(
      (
        await q("SELECT password_hash FROM users WHERE id=$1", [existingUser])
      )[0].password_hash,
      "KEEP-PASSWORD",
    );
    assert.equal(
      (
        await q(
          "SELECT website_document FROM business_profiles WHERE organization_id=$1",
          [existingOrg],
        )
      )[0].website_document.headline,
      "KEEP EXISTING CONTENT",
    );
  } finally {
    await db.close();
  }
});
test("a taken address rolls back token consumption and every new account/site row, allowing a corrected retry", async () => {
  const { db, q } = await fixture();
  try {
    const { tokenHash } = await prepared(q),
      before = await counts(q),
      request = newClaim(tokenHash);
    await assert.rejects(
      () => claim.claimWebsite(q, { ...request, subdomain: "already-taken" }),
      (error) => error.code === "23505",
    );
    assert.deepEqual(await counts(q), before);
    assert.ok(await store.invitationDraft(q, tokenHash));
    await claim.claimWebsite(q, {
      ...request,
      subdomain: "available-corrected",
    });
    assert.equal((await counts(q)).sites, before.sites + 1);
  } finally {
    await db.close();
  }
});
test("expired/revoked links, a disabled creator, wrong-account claims and foreign tenant injection fail closed", async () => {
  const { db, q } = await fixture();
  try {
    const { id, tokenHash } = await prepared(q, {
        email: "existing@example.test",
      }),
      before = await counts(q);
    await assert.rejects(
      () => claim.claimWebsite(q, newClaim(tokenHash)),
      /different account/,
    );
    await assert.rejects(
      () =>
        claim.claimWebsite(q, {
          ...newClaim(tokenHash),
          passwordHash: null,
          userId: existingUser,
          organizationId: foreignOrg,
        }),
      /different account/,
    );
    assert.deepEqual(await counts(q), before);
    await q("UPDATE admin_users SET disabled_at=now() WHERE id=$1", [actor]);
    assert.equal(await store.invitationDraft(q, tokenHash), null);
    await assert.rejects(
      () =>
        claim.claimWebsite(q, {
          ...newClaim(tokenHash),
          passwordHash: null,
          userId: existingUser,
          organizationId: existingOrg,
        }),
      /unavailable/,
    );
    await q("UPDATE admin_users SET disabled_at=NULL WHERE id=$1", [actor]);
    await q(
      "UPDATE client_website_drafts SET invite_expires_at=now()-interval '1 day' WHERE id=$1",
      [id],
    );
    assert.equal(await store.invitationDraft(q, tokenHash), null);
    await assert.rejects(
      () =>
        claim.claimWebsite(q, {
          ...newClaim(tokenHash),
          passwordHash: null,
          userId: existingUser,
          organizationId: existingOrg,
        }),
      /unavailable/,
    );
    assert.deepEqual(await counts(q), before);
  } finally {
    await db.close();
  }
});

test("owner actions enforce roles, validate preview capability hashes, report email uncertainty and use existing password/session helpers on acceptance", async () => {
  const { db, q } = await fixture();
  try {
    let role = "owner",
      session = null,
      failSession = false,
      delivery = { ok: true };
    const sent = [],
      sessions = [];
    const auth = load("../src/lib/db/auth.ts", {
      "./client": {
        getSql: () => {
          throw Error("Unexpected auth SQL in test");
        },
      },
      "@/lib/security/auth-rate-limit": { authRateLimit: async () => {} },
      "@/lib/subdomain-allocation": allocation,
    });
    const service = load("../src/lib/client-websites/service.ts", {
      "server-only": {},
      "next/headers": { headers: async () => new Headers({ "x-real-ip": "192.0.2.17" }) },
      "@/lib/custom/service": { query: q },
      "@/lib/admin-session": {
        requireAdminCapability: async (cap) => {
          if (!permissions.can(role, cap, { manage_client_websites: true }))
            throw Error("Only the platform owner can prepare client websites.");
          return { id: actor };
        },
      },
      "@/lib/security/auth-rate-limit": { authRateLimit: async () => {} },
      "@/lib/session": {
        getSession: async () => session,
        startSession: async (userId, organizationId) => {
          if (failSession) throw Error("Session service unavailable");
          sessions.push({ userId, organizationId });
          session = { userId, organizationId };
        },
      },
      "@/lib/db/auth": auth,
      "@/lib/email": {
        sendClientWebsiteInvitationEmail: async (value) => {
          sent.push(value);
          return delivery;
        },
      },
      "@/lib/website-templates": templates,
      "@/lib/websites/model": load("../src/lib/websites/model.ts", {
        "@/lib/subdomain": subdomain,
      }),
      "@/lib/subdomain": subdomain,
      "./model": model,
      "./claim": claim,
      "./store": store,
    });
    const actions = load("../src/lib/actions/client-website-actions.ts", {
      "next/headers": { headers: async () => new Headers() },
      "next/cache": { revalidatePath: () => {} },
      "@/lib/custom/service": { query: q },
      "@/lib/security/auth-rate-limit": { authRateLimit: async () => {} },
      "@/lib/client-websites/store": store,
      "@/lib/client-websites/service": service,
      "@/lib/client-websites/model": model,
    });
    const id = await store.createDraft(q, actor, input),
      before = await counts(q);
    role = "support";
    for (const call of [
      () => actions.createClientWebsiteAction(input),
      () =>
        actions.saveClientWebsiteAction(
          id,
          0,
          input,
          templates.templateDraft(input.templateId),
        ),
      () => actions.createClientPreviewAction(id),
      () => actions.getClientPreviewAction(id),
      () => actions.updateClientPreviewExpirationAction(id, { expiration: "never" }),
      () => actions.revokeClientPreviewAction(id),
      () => actions.reactivateClientPreviewAction(id, { expiration: "never" }),
      () => actions.regenerateClientPreviewAction(id, { expiration: "never" }),
      () => actions.inviteClientWebsiteOwnerAction(id, 0),
      () => actions.revokeClientWebsiteInvitationAction(id),
    ])
      assert.equal((await call()).ok, false);
    assert.deepEqual(await counts(q), before);
    assert.equal(sent.length, 0);
    role = "owner";
    const preview = await service.newPreview(id),
      viewToken = preview.url.split("/").at(-1);
    assert.ok(model.validToken(viewToken));
    assert.equal(
      (
        await q("SELECT preview_hash FROM client_website_drafts WHERE id=$1", [
          id,
        ])
      )[0].preview_hash,
      hash(viewToken),
    );
    assert.notEqual(viewToken, hash(viewToken));
    assert.equal("preview_token" in (await store.ownerDraft(q, actor, id)), false);
    assert.equal(await service.publicInvitation(viewToken), null);
    delivery = { ok: false, uncertain: true };
    await assert.rejects(
      () => service.sendInvitation(id, 0),
      /could not be confirmed/,
    );
    assert.equal(
      (await store.ownerDraft(q, actor, id)).invite_delivery,
      "UNKNOWN",
    );
    assert.equal((await store.ownerDraft(q, actor, id)).state, "INVITED");
    await assert.rejects(
      () => service.sendInvitation(id, 0),
      /active invitation/,
    );
    assert.equal(
      sent.length,
      1,
      "an ambiguous email is not blindly sent twice",
    );
    await store.revokeInvitation(q, actor, id);
    delivery = { ok: false, uncertain: false };
    await assert.rejects(
      () => service.sendInvitation(id, 1),
      /Email delivery failed/,
    );
    assert.equal((await store.ownerDraft(q, actor, id)).state, "DRAFT");
    delivery = { ok: true };
    await service.sendInvitation(id, 1);
    const mail = sent.at(-1),
      inviteToken = new URL(mail.url).searchParams.get("token");
    assert.equal(mail.to, input.email);
    assert.ok(model.validToken(inviteToken));
    assert.equal(
      (
        await q("SELECT invite_hash FROM client_website_drafts WHERE id=$1", [
          id,
        ])
      )[0].invite_hash,
      hash(inviteToken),
    );
    assert.ok(
      !JSON.stringify(
        await q("SELECT detail FROM distribution_audit"),
      ).includes(inviteToken),
    );
    await assert.rejects(
      () =>
        service.acceptWebsite(viewToken, {
          password: "Correct-password-2026",
          confirmPassword: "Correct-password-2026",
          subdomain: input.subdomain,
        }),
      /unavailable/,
    );
    await assert.rejects(
      () =>
        service.acceptWebsite(inviteToken, {
          password: "short",
          confirmPassword: "short",
          subdomain: input.subdomain,
        }),
      /Use at least/,
    );
    session = { userId: existingUser, organizationId: existingOrg };
    await assert.rejects(
      () => service.acceptWebsite(inviteToken, { subdomain: input.subdomain }),
      /different email/,
    );
    session = null;
    const accepted = await service.acceptWebsite(inviteToken, {
      password: "Correct-password-2026",
      confirmPassword: "Correct-password-2026",
      subdomain: input.subdomain,
    });
    assert.match(
      accepted.href,
      /^\/business\/website\/template\?site=[a-f0-9-]+$/,
    );
    assert.equal(accepted.sessionReady, true);
    assert.equal(sessions.length, 1);
    const user = (
      await q("SELECT password_hash FROM users WHERE email=$1", [input.email])
    )[0];
    assert.notEqual(user.password_hash, "Correct-password-2026");
    assert.equal(
      await auth.verifyPassword("Correct-password-2026", user.password_hash),
      true,
    );
    const second = await store.createDraft(q, actor, {
      ...input,
      email: "second@example.test",
      subdomain: "second-client",
    });
    await service.sendInvitation(second, 0);
    const secondToken = new URL(sent.at(-1).url).searchParams.get("token");
    session = null;
    failSession = true;
    const recovered = await service.acceptWebsite(secondToken, {
      password: "Another-password-2026",
      confirmPassword: "Another-password-2026",
      subdomain: "second-client",
    });
    assert.equal(recovered.sessionReady, false);
    assert.equal((await store.ownerDraft(q, actor, second)).state, "CLAIMED");
  } finally {
    await db.close();
  }
});

test("private preview/invitation pages are uncached, unindexable and excluded from the private bootstrap; deleted inviters cannot leave active links", async () => {
  const config = load("../next.config.ts").default;
  const headers = await config.headers();
  for (const source of ["/website-preview/:path*", "/website-invitation"]) {
    const values = Object.fromEntries(
      headers
        .find((row) => row.source === source)
        .headers.map((row) => [row.key, row.value]),
    );
    assert.match(values["Cache-Control"], /private.*no-store/);
    assert.match(values["X-Robots-Tag"], /noindex.*nofollow/);
    assert.equal(values["Referrer-Policy"], "no-referrer");
    assert.equal(values["X-Frame-Options"], "DENY");
  }
  const bootstrap = load("../src/lib/business-bootstrap.ts");
  assert.equal(
    bootstrap.needsBusinessBootstrap("/website-preview/" + "a".repeat(64)),
    false,
  );
  assert.equal(
    bootstrap.needsBusinessBootstrap(
      "/website-invitation?token=" + "a".repeat(64),
    ),
    false,
  );
  const { db, q } = await fixture();
  try {
    const { id, tokenHash } = await prepared(q);
    await store.setPreview(q, actor, id, hash("delete-inviter-preview"));
    await q("DELETE FROM admin_users WHERE id=$1", [actor]);
    assert.equal(
      await store.previewDraft(q, hash("delete-inviter-preview")),
      null,
    );
    assert.equal(await store.invitationDraft(q, tokenHash), null);
  } finally {
    await db.close();
  }
});
