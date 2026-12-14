import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { PGlite } from "@electric-sql/pglite";
import * as subdomain from "../src/lib/subdomain.ts";
import { load } from "./fixtures/lifecycle-db.mjs";

function allocator(crypto = { randomBytes() { throw Error("Randomness must be a last resort"); } }) {
  return load("src/lib/subdomain-allocation.ts", {
    "server-only": {}, "node:crypto": crypto, "@/lib/subdomain": subdomain,
  });
}

async function fixture() {
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,email text UNIQUE,password_hash text,phone text,avatar_url text);
    CREATE TABLE organizations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,slug text UNIQUE);
    CREATE TABLE business_profiles(organization_id uuid PRIMARY KEY REFERENCES organizations(id),business_type text,display_name text,subdomain text UNIQUE);
    CREATE TABLE organization_members(id uuid DEFAULT gen_random_uuid(),organization_id uuid,user_id uuid,name text,email text,role text,title text,active boolean);
    CREATE TABLE infrastructure_accounts(organization_id uuid,renewal_date date);
    CREATE TABLE website_metric_events(organization_id uuid,created_at timestamptz DEFAULT now());`);
  await db.exec(readFileSync(new URL("../migrations/073_multiple_websites.sql", import.meta.url), "utf8"));
  const q = async (text, params = []) => (await db.query(text, params)).rows;
  const sql = (parts, ...params) => q(parts.reduce((text, part, i) => text + part + (i < params.length ? "$" + (i + 1) : ""), ""), params);
  sql.query = q;
  const allocation = allocator();
  const auth = load("src/lib/db/auth.ts", {
    bcryptjs: bcrypt, "./client": { getSql: () => sql },
    "@/lib/security/auth-rate-limit": {}, "@/lib/subdomain-allocation": allocation,
  });
  return { db, q, sql, auth, allocation };
}

const signup = (email, businessName = "New Life Pharmacy") => ({
  name: "Business Owner", email, password: "fixture-password", businessName, businessType: "general",
});

test("a real business named Demo never receives the internal demo organization sentinel", async () => {
  const f = await fixture();
  try {
    const created = await f.auth.signup(signup("demo-customer@example.test", "Demo"));
    assert.equal(subdomain.subdomainFormatError("demo"), "That name is reserved — please choose another.");
    assert.equal(subdomain.subdomainCandidates("Demo")[0], "demong");
    const account = (await f.q("SELECT o.slug,p.subdomain FROM organizations o JOIN business_profiles p ON p.organization_id=o.id WHERE o.id=$1", [created.organizationId]))[0];
    assert.deepEqual(account, { slug: "demong", subdomain: "demong" });
    assert.equal((await f.q("SELECT count(*)::int count FROM organizations WHERE slug='demo'"))[0].count, 0);
  } finally { await f.db.close(); }
});

test("new signups use a clean name, and registry or organization collisions use deterministic alternatives", async () => {
  const f = await fixture();
  try {
    const first = await f.auth.signup(signup("first@example.test"));
    const clean = subdomain.cleanSubdomain("New Life Pharmacy");
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [first.organizationId]))[0].subdomain, clean);
    assert.match(first.organizationId, /^[a-f0-9-]{36}$/);

    // A separate website and a legacy organization slug both reserve candidates.
    const choices = subdomain.subdomainCandidates("New Life Pharmacy", { businessType: "general" });
    await f.q("INSERT INTO business_websites(organization_id,name,subdomain,template_id,document) VALUES($1,'Additional site',$2,'test','{}')", [first.organizationId, choices[1]]);
    await f.q("INSERT INTO organizations(name,slug) VALUES('Legacy account',$1)", [choices[2]]);
    const next = await f.auth.signup(signup("next@example.test"));
    const profile = (await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [next.organizationId]))[0];
    assert.equal(profile.subdomain, choices[3]);
    assert.notEqual(next.organizationId, first.organizationId);
    assert.equal((await f.q("SELECT count(*)::int count FROM users"))[0].count, 2);
  } finally { await f.db.close(); }
});

test("a raced registry claim rolls back the whole signup before a deterministic retry", async () => {
  const f = await fixture();
  try {
    const clean = subdomain.cleanSubdomain("Bright Care"), owner = randomUUID();
    const originalQuery = f.sql.query;
    let raced = false;
    f.sql.query = async (text, params) => {
      const result = await originalQuery(text, params);
      if (!raced && text.startsWith("SELECT subdomain FROM website_subdomains")) {
        raced = true;
        await f.q("INSERT INTO organizations(id,name,slug) VALUES($1,'Existing owner','existing-owner')", [owner]);
        await f.q("INSERT INTO business_websites(organization_id,name,subdomain,template_id,document) VALUES($1,'Racing website',$2,'test','{}')", [owner, clean]);
      }
      return result;
    };
    const created = await f.auth.signup(signup("race@example.test", "Bright Care"));
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [created.organizationId]))[0].subdomain, subdomain.subdomainCandidates("Bright Care", { businessType: "general" })[1]);
    assert.equal((await f.q("SELECT count(*)::int count FROM users"))[0].count, 1);
    assert.equal((await f.q("SELECT count(*)::int count FROM organizations"))[0].count, 2);
    assert.equal((await f.q("SELECT count(*)::int count FROM infrastructure_accounts"))[0].count, 1);
  } finally { await f.db.close(); }
});

test("an unrelated unique failure stops immediately; manual host conflicts are never silently changed", async () => {
  const { allocateSubdomain } = allocator();
  for (const [constraint, options] of [["users_email_key", {}], ["business_websites_subdomain_key", { retryAddressConflicts: false }]]) {
    let writes = 0;
    await assert.rejects(allocateSubdomain(async () => [], { name: "Bright Care" }, async () => {
      writes += 1;
      throw Object.assign(Error("taken"), { code: "23505", constraint });
    }, options), /taken/);
    assert.equal(writes, 1);
  }
});

test("only exhausted readable candidates use a bounded random fallback", async () => {
  let randomCalls = 0;
  const { allocateSubdomain } = allocator({ randomBytes: () => { randomCalls += 1; return Buffer.from("a1b2c3", "hex"); } });
  const names = subdomain.subdomainCandidates("Bright Care", { city: "Lagos" });
  const result = await allocateSubdomain(async () => names.map(subdomain => ({ subdomain })), { name: "Bright Care", city: "Lagos" }, async slug => slug);
  assert.equal(result.subdomain, "brightcare-a1b2c3");
  assert.equal(randomCalls, 1);
  let writes = 0;
  await assert.rejects(allocateSubdomain(async () => names.map(subdomain => ({ subdomain })), { name: "Bright Care", city: "Lagos" }, async () => {
    writes += 1;
    throw Object.assign(Error("taken"), { code: "23505", constraint: "organizations_slug_key" });
  }), /Could not find an available/);
  assert.ok(writes <= 3);
  assert.equal(randomCalls, 4);
});
