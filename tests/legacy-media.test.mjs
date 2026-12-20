import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import ts from "typescript";
import sharp from "sharp";
import { PGlite } from "@electric-sql/pglite";

// This suite cannot obtain a real database/provider connection, even when run
// from a developer shell that already has production environment variables.
const environmentKeys = [...new Set([
  "DATABASE_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING", "POSTGRES_PRISMA_URL", "NEON_DATABASE_URL", "RESEND_API_KEY", "BLOB_READ_WRITE_TOKEN",
  ...Object.keys(process.env).filter(key => /^(?:DATABASE_URL|POSTGRES_|NEON_|RESEND_|BLOB_|PG(?:HOST|PORT|USER|PASSWORD|DATABASE|SERVICE|SSLMODE)$)/.test(key)),
])];
const savedEnvironment = new Map(environmentKeys.map(key => [key, process.env[key]]));
for (const key of environmentKeys) delete process.env[key];
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error("Network calls are forbidden in legacy media tests"); };
after(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of savedEnvironment) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

function load(path, dependencies = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unmocked dependency: ${name}`);
    return dependencies[name];
  }, loaded, loaded.exports);
  return loaded.exports;
}

const model = load("../src/lib/website-media/model.ts");
const store = load("../src/lib/website-media/store.ts", { "server-only": {}, "./model": model });
const image = load("../src/lib/website-media/image.ts", { "server-only": {}, "./model": model, sharp });
const org = "20000000-0000-4000-8000-000000000001";
const other = "20000000-0000-4000-8000-000000000002";
const user = "20000000-0000-4000-8000-000000000003";
const outsider = "20000000-0000-4000-8000-000000000004";
const hosted = pathname => `https://mock-store.public.blob.vercel-storage.com/${pathname}`;
const inline = name => `data:image/png;base64,${Buffer.from(name).toString("base64")}`;
const png = async () => sharp({ create: { width: 80, height: 50, channels: 3, background: "orange" } }).withMetadata().png().toBuffer();
const asInline = bytes => `data:image/png;base64,${bytes.toString("base64")}`;

async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE TABLE organizations(id uuid PRIMARY KEY);
    CREATE TABLE organization_members(organization_id uuid,user_id uuid,active boolean NOT NULL DEFAULT true,role text NOT NULL DEFAULT 'owner');
    CREATE TABLE business_profiles(organization_id uuid PRIMARY KEY,content jsonb,website_deleted_at timestamptz,website_purged_at timestamptz);
    CREATE TABLE business_websites(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,content jsonb,deleted_at timestamptz,purged_at timestamptz);
    CREATE TABLE products(organization_id uuid,content jsonb);
    CREATE TABLE services(organization_id uuid,content jsonb);
    CREATE TABLE sales(organization_id uuid,content jsonb);
    CREATE TABLE invoices(organization_id uuid,content jsonb);
    CREATE TABLE users(id uuid PRIMARY KEY,avatar_url text);
    CREATE TABLE client_website_drafts(organization_id uuid,document jsonb);
    CREATE TABLE infrastructure_accounts(organization_id uuid PRIMARY KEY,storage_used_bytes bigint NOT NULL DEFAULT 0,storage_limit_bytes bigint NOT NULL DEFAULT 1000000);
    CREATE TABLE image_uploads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid NOT NULL REFERENCES organizations(id),url text NOT NULL,size_bytes bigint NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
    INSERT INTO organizations VALUES('${org}'),('${other}');
    INSERT INTO infrastructure_accounts(organization_id) VALUES('${org}'),('${other}');
    INSERT INTO organization_members(organization_id,user_id) VALUES('${org}','${user}'),('${other}','${outsider}');
    INSERT INTO users(id) VALUES('${user}'),('${outsider}');
    INSERT INTO business_profiles(organization_id) VALUES('${org}'),('${other}');`);
  await db.exec(readFileSync(new URL("../migrations/091_website_media.sql", import.meta.url), "utf8"));
  const statements = [];
  const query = async (text, params = []) => {
    statements.push({ text, params });
    return (await db.query(text, params)).rows;
  };
  const usage = async (organizationId = org) => Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [organizationId]))[0].storage_used_bytes);
  return { db, query, statements, usage };
}

function api(query, blob = {}, entitlement = { entitled: false, source: "none" }) {
  // The tagged SQL bridge runs the real storage reclamation statement in PGlite.
  const sql = (parts, ...values) => query(parts.reduce((text, part, index) => text + (index ? `$${index}` : "") + part, ""), values);
  sql.query = query;
  const entitlements = { getEntitlement: async () => entitlement, hasFullAccess: async () => false };
  const storage = load("../src/lib/db/storage.ts", {
    "server-only": {}, "./client": { getSql: () => sql }, "./entitlements": entitlements,
    "@/lib/billing": { computeStorageOverageKobo: () => 0 },
  });
  const never = async () => assert.fail("Unexpected Blob provider call");
  return {
    ...load("../src/lib/blob.ts", {
      "server-only": {}, "@vercel/blob": { put: never, del: never, ...blob },
      "@/lib/db/client": { getSql: () => sql }, "@/lib/db/entitlements": entitlements,
      "@/lib/db/storage": storage, "@/lib/website-media/image": image,
      "@/lib/website-media/model": model, "@/lib/website-media/store": store,
    }),
    storage,
  };
}

test("existing URLs pass through without storage or database calls", async () => {
  const media = api(async () => assert.fail("Existing hosted URLs must not query storage"));
  for (const value of [undefined, null, "", hosted("old/logo.png"), "https://customer.example/image.jpg"])
    assert.equal(await media.persistImage(value, "logos", org), value);
});

test("the harness removes real service credentials and rejects unmocked dependencies or fetch", async () => {
  for (const key of environmentKeys) assert.equal(process.env[key], undefined, key);
  await assert.rejects(() => fetch("https://provider.invalid/test"), /Network calls are forbidden/);
  assert.throws(() => load("../src/lib/db/client.ts"), /Unmocked dependency: @neondatabase\/serverless/);
  assert.throws(() => load("../src/lib/blob.ts"), /Unmocked dependency: server-only/);
  const media = api(async () => assert.fail("Unconfigured cleanup must not query storage"));
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 0, pending: 0 });
});

test("unchanged inline images are accepted only from the organization's ledger or saved references", async t => {
  const f = await fixture(t);
  delete process.env.BLOB_READ_WRITE_TOKEN;
  const media = api(f.query);
  const ledgerImage = inline("owned ledger");
  await f.query("INSERT INTO image_uploads(organization_id,url,size_bytes) VALUES($1,$2,11)", [org, ledgerImage]);
  assert.equal(await media.persistImage(ledgerImage, "logos", org), ledgerImage);

  for (const table of ["business_profiles", "business_websites", "products", "services", "sales", "invoices", "client_website_drafts"]) {
    const value = inline(table);
    const column = table === "client_website_drafts" ? "document" : "content";
    if (table === "business_profiles")
      await f.query(`UPDATE ${table} SET ${column}=$2::jsonb WHERE organization_id=$1`, [org, JSON.stringify({ nested: [{ image: value }] })]);
    else
      await f.query(`INSERT INTO ${table}(organization_id,${column}) VALUES($1,$2::jsonb)`, [org, JSON.stringify({ nested: [{ image: value }] })]);
    assert.equal(await media.persistImage(value, "receipts", org), value, table);
  }
  const avatar = inline("owned avatar");
  await f.query("UPDATE users SET avatar_url=$2 WHERE id=$1", [user, avatar]);
  assert.equal(await media.persistImage(avatar, "avatars", org), avatar);

  const prefix = inline("a longer saved string");
  await f.query("UPDATE business_profiles SET content=$2::jsonb WHERE organization_id=$1", [org, JSON.stringify({ note: `${prefix} suffix` })]);
  await assert.rejects(() => media.persistImage(prefix, "logos", org), /storage is temporarily unavailable/);

  const foreign = inline("other organization's image");
  await f.query("INSERT INTO image_uploads(organization_id,url,size_bytes) VALUES($1,$2,9)", [other, foreign]);
  await f.query("UPDATE business_profiles SET content=$2::jsonb WHERE organization_id=$1", [other, JSON.stringify({ logo: foreign })]);
  await f.query("UPDATE users SET avatar_url=$2 WHERE id=$1", [outsider, foreign]);
  const before = f.statements.length;
  await assert.rejects(() => media.persistImage(foreign, "avatars", org), /storage is temporarily unavailable/);
  assert.ok(f.statements.slice(before).every(statement => /^SELECT\b/i.test(statement.text.trim())));
  assert.equal(await f.usage(), 0);
  assert.equal((await f.query("SELECT * FROM image_uploads")).length, 2);
});

test("missing Blob configuration rejects new inline uploads without writing quota or data URLs", async t => {
  const f = await fixture(t);
  const media = api(f.query);
  delete process.env.BLOB_READ_WRITE_TOKEN;
  const value = asInline(await png());
  await assert.rejects(() => media.persistImage(value, "products", org), /storage is temporarily unavailable/);
  assert.equal((await f.query("SELECT * FROM image_uploads")).length, 0);
  assert.equal(await f.usage(), 0);
  assert.ok(f.statements.every(statement => /^SELECT\b/i.test(statement.text.trim())));
});

test("new inline PNGs become metadata-free WebP Blob objects with exact ledger accounting", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only-never-sent";
  const uploads = [];
  const media = api(f.query, {
    put: async (pathname, bytes, options) => {
      uploads.push({ pathname, bytes, options });
      return { pathname, url: hosted(pathname) };
    },
  });
  const value = asInline(await png());
  const url = await media.persistImage(value, "receipts", org);
  assert.equal(uploads.length, 1);
  const upload = uploads[0];
  assert.match(upload.pathname, new RegExp(`^legacy-media/${org}/receipts/[a-f0-9-]{36}\\.webp$`));
  assert.equal(url, hosted(upload.pathname));
  assert.deepEqual(upload.options, { access: "public", contentType: "image/webp", addRandomSuffix: false, allowOverwrite: false });
  const metadata = await sharp(upload.bytes).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.exif, undefined);
  const [row] = await f.query("SELECT * FROM image_uploads");
  assert.deepEqual([row.state, row.url, row.mime, row.width, row.height, row.website_id], ["ready", url, "image/webp", 80, 50, null]);
  assert.equal(row.reservation_expires_at, null);
  assert.equal(Number(row.size_bytes), upload.bytes.length);
  assert.equal(await f.usage(), upload.bytes.length);
  assert.notEqual(row.url, value);
});

test("invalid new inline bytes fail before any reservation or Blob call", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  const media = api(f.query);
  for (const value of ["data:image/svg+xml;base64,PHN2Zy8+", "data:image/png;base64,ab==", inline("not an image"), "data:image/png;base64,AAAA\n"])
    await assert.rejects(() => media.persistImage(value, "logos", org), /valid JPG|could not be read/);
  assert.equal((await f.query("SELECT * FROM image_uploads")).length, 0);
  assert.equal(await f.usage(), 0);
  assert.ok(f.statements.every(statement => /^SELECT\b/i.test(statement.text.trim())));
});

test("simultaneous legacy upload services reserve a finite plan quota atomically", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  const bytes = await png();
  const optimized = await image.optimizeWebsiteImage(new Blob([bytes]));
  await f.query("UPDATE infrastructure_accounts SET storage_limit_bytes=$2 WHERE organization_id=$1", [org, optimized.bytes.length]);
  const uploads = [];
  const media = api(f.query, { put: async pathname => { uploads.push(pathname); return { pathname, url: hosted(pathname) }; } }, {
    entitled: true, source: "website_plan", storageBytes: optimized.bytes.length,
  });
  const results = await Promise.allSettled([media.persistImage(asInline(bytes), "logos", org), media.persistImage(asInline(bytes), "covers", org)]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.match(results.find(result => result.status === "rejected").reason.message, /allowance is full/);
  assert.equal(uploads.length, 1);
  assert.equal((await f.query("SELECT * FROM image_uploads")).length, 1);
  assert.equal(await f.usage(), optimized.bytes.length);
});

test("a ledger insertion error rolls back reserved quota and never falls back to inline storage", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  await f.db.exec("ALTER TABLE image_uploads ADD CONSTRAINT simulated_ledger_failure CHECK(width IS NULL OR width<>80)");
  const media = api(f.query);
  await assert.rejects(async () => media.persistImage(asInline(await png()), "logos", org), /simulated_ledger_failure/);
  assert.equal(await f.usage(), 0);
  assert.equal((await f.query("SELECT * FROM image_uploads")).length, 0);
});

test("an ambiguous Blob PUT retains quota until the lease expires and cleanup removes the owned key", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  const objects = new Set(), deleted = [];
  const media = api(f.query, {
    put: async pathname => { objects.add(pathname); throw Error("Response lost after object write"); },
    del: async pathname => { deleted.push(pathname); objects.delete(pathname); },
  });
  await assert.rejects(async () => media.persistImage(asInline(await png()), "products", org), /could not be confirmed/);
  const [row] = await f.query("SELECT * FROM image_uploads");
  assert.equal(row.state, "failed");
  assert.equal(row.url, "");
  assert.equal(row.quota_released_at, null);
  assert.ok((new Date(row.reservation_expires_at).getTime() - Date.now()) > 59 * 60_000);
  assert.ok(await f.usage() > 0);
  assert.equal(deleted.length, 0);
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 0, pending: 0 });
  assert.ok(objects.has(row.blob_pathname));
  await f.query("UPDATE image_uploads SET reservation_expires_at=now()-interval '1 second' WHERE id=$1", [row.id]);
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 1, pending: 0 });
  assert.deepEqual(deleted, [row.blob_pathname]);
  assert.equal(objects.size, 0);
  assert.equal(await f.usage(), 0);
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 0, pending: 0 });
  assert.equal(deleted.length, 1);
});

test("failed cleanup retains quota and retries the same owned object after the provider recovers", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  const errors = t.mock.method(console, "error", () => {});
  let deletionFails = true;
  const deleted = [];
  const media = api(f.query, {
    put: async () => { throw Error("Unknown provider outcome"); },
    del: async pathname => {
      deleted.push(pathname);
      if (deletionFails) throw Error("Provider is temporarily unavailable");
    },
  });
  await assert.rejects(async () => media.persistImage(asInline(await png()), "receipts", org), /could not be confirmed/);
  const [row] = await f.query("SELECT * FROM image_uploads");
  await f.query("UPDATE image_uploads SET reservation_expires_at=now()-interval '1 second' WHERE id=$1", [row.id]);
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 0, pending: 1 });
  assert.equal(await f.usage(), Number(row.size_bytes));
  assert.equal((await f.query("SELECT quota_released_at FROM image_uploads WHERE id=$1", [row.id]))[0].quota_released_at, null);
  assert.equal(errors.mock.callCount(), 1);
  deletionFails = false;
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 1, pending: 0 });
  assert.deepEqual(deleted, [row.blob_pathname, row.blob_pathname]);
  assert.equal(await f.usage(), 0);
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 0, pending: 0 });
  assert.equal(deleted.length, 2);
});

test("cleanup touches expired legacy reservations only and never deletes a ready or active image", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  const deleted = [];
  const media = api(f.query, { del: async pathname => deleted.push(pathname) });
  const reserve = async (sizeBytes, options = {}) => {
    const id = randomUUID();
    return store.reserveImageUpload(f.query, {
      organizationId: org, id, pathname: `legacy-media/${org}/products/${id}.webp`,
      sizeBytes, unlimited: false, mime: "image/webp", width: 80, height: 50, ...options,
    });
  };
  const expired = await reserve(11);
  const active = await reserve(13);
  const ready = await reserve(17);
  const website = await reserve(19, { websiteId: "primary", userId: user });
  await store.finishImageUpload(f.query, ready, hosted(ready.pathname));
  await f.query("UPDATE image_uploads SET reservation_expires_at=now()-interval '1 second' WHERE id=ANY($1::uuid[])", [[expired.id, ready.id, website.id]]);
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 1, pending: 0 });
  assert.deepEqual(deleted, [expired.pathname]);
  assert.equal(await f.usage(), 49);
  const rows = await f.query("SELECT id,state,quota_released_at FROM image_uploads");
  assert.equal(rows.find(row => row.id === ready.id).state, "ready");
  assert.equal(rows.find(row => row.id === active.id).state, "reserved");
  assert.equal(rows.find(row => row.id === website.id).state, "reserved");
  for (const reservation of [active, ready, website])
    assert.equal(rows.find(row => row.id === reservation.id).quota_released_at, null);
  await assert.rejects(() => store.finishImageUpload(f.query, expired, hosted(expired.pathname)), /expired/);
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 0, pending: 0 });
});

test("cleanup refuses invalid or foreign reservation keys without releasing their quota", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  t.mock.method(console, "error", () => {});
  const media = api(f.query);
  for (const pathname of [
    `legacy-media/${other}/logos/${randomUUID()}.webp`,
    `legacy-media/${org}/unknown/${randomUUID()}.webp`,
    `legacy-media/${org}/logos/${randomUUID()}.webp`,
  ]) {
    await store.reserveImageUpload(f.query, { organizationId: org, id: randomUUID(), pathname, sizeBytes: 7, unlimited: false });
  }
  await f.query("UPDATE image_uploads SET reservation_expires_at=now()-interval '1 second'");
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 0, pending: 3 });
  assert.equal(await f.usage(), 21);
  assert.ok((await f.query("SELECT * FROM image_uploads")).every(row => row.quota_released_at === null));
});

test("a lost database response after finalization preserves the ready object and its quota", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  const deleted = [];
  const losingResponse = async (text, params = []) => {
    const rows = await f.query(text, params);
    if (text.startsWith("UPDATE image_uploads SET url=")) throw Error("Response lost after commit");
    return rows;
  };
  const media = api(losingResponse, {
    put: async pathname => ({ pathname, url: hosted(pathname) }),
    del: async pathname => deleted.push(pathname),
  });
  await assert.rejects(async () => media.persistImage(asInline(await png()), "services", org), /could not be confirmed/);
  const [row] = await f.query("SELECT * FROM image_uploads");
  assert.equal(row.state, "ready");
  assert.equal(row.url, hosted(row.blob_pathname));
  assert.equal(row.quota_released_at, null);
  assert.equal(await f.usage(), Number(row.size_bytes));
  assert.deepEqual(deleted, []);
  assert.deepEqual(await media.cleanupLegacyImageReservations(), { cleaned: 0, pending: 0 });
});

test("a completed PUT with a mismatched response cleans only the reservation key without an inline fallback", async t => {
  const f = await fixture(t);
  process.env.BLOB_READ_WRITE_TOKEN = "fixture-only";
  const deleted = [], uploads = [];
  const media = api(f.query, {
    put: async pathname => { uploads.push(pathname); return { pathname, url: hosted("somebody-elses/image.webp") }; },
    del: async pathname => deleted.push(pathname),
  });
  await assert.rejects(async () => media.persistImage(asInline(await png()), "covers", org), /could not be confirmed/);
  assert.deepEqual(deleted, uploads);
  const [row] = await f.query("SELECT * FROM image_uploads");
  assert.equal(row.state, "failed");
  assert.equal(row.url, "");
  assert.notEqual(row.quota_released_at, null);
  assert.equal(await f.usage(), 0);
});

test("releasing hosted URLs never deletes ready objects or another organization's media", async t => {
  const f = await fixture(t);
  const urls = [];
  for (const organizationId of [org, other]) {
    const id = randomUUID(), pathname = `legacy-media/${organizationId}/logos/${id}.webp`;
    urls.push(hosted(pathname));
    await f.query("INSERT INTO image_uploads(id,organization_id,url,size_bytes,blob_pathname) VALUES($1,$2,$3,37,$4)", [id, organizationId, hosted(pathname), pathname]);
    await f.query("UPDATE infrastructure_accounts SET storage_used_bytes=37 WHERE organization_id=$1", [organizationId]);
  }
  const media = api(f.query);
  const before = f.statements.length;
  for (const url of [...urls, "https://customer.example/shared.png", null, undefined]) await media.releaseImage(url, org);
  assert.equal(f.statements.length, before);
  assert.equal((await f.query("SELECT * FROM image_uploads")).length, 2);
  assert.equal(await f.usage(), 37);
  assert.equal(await f.usage(other), 37);
});

test("inline references in any tenant preserve media; concurrent unreferenced reclamation releases each byte once", async t => {
  const f = await fixture(t);
  const value = inline("shared legacy photo");
  await f.query("INSERT INTO image_uploads(organization_id,url,size_bytes) VALUES($1,$3,7),($1,$3,11),($2,$3,13)", [org, other, value]);
  await f.query("UPDATE infrastructure_accounts SET storage_used_bytes=CASE WHEN organization_id=$1 THEN 18 ELSE 13 END", [org]);
  const media = api(f.query);
  // Deleted websites retain shared images while they remain recoverable.
  await f.query("INSERT INTO business_websites(organization_id,content,deleted_at) VALUES($1,$2::jsonb,now())", [other, JSON.stringify({ hero: value })]);
  await media.releaseImage(value, org);
  assert.equal((await f.query("SELECT * FROM image_uploads")).length, 3);
  await f.query("DELETE FROM business_websites");
  await f.query("UPDATE business_profiles SET content=$2::jsonb WHERE organization_id=$1", [org, JSON.stringify({ gallery: [value] })]);
  await media.releaseImage(value, org);
  assert.equal(await f.usage(), 18);
  // A longer string containing the data URL is not an exact saved image URL.
  await f.query("UPDATE business_profiles SET content=$2::jsonb WHERE organization_id=$1", [org, JSON.stringify({ note: `${value} suffix` })]);
  await Promise.all([media.releaseImage(value, org), media.releaseImage(value, org)]);
  assert.equal(await f.usage(), 0);
  assert.equal(await f.usage(other), 13);
  const rows = await f.query("SELECT organization_id,size_bytes FROM image_uploads");
  assert.deepEqual(rows.map(row => [row.organization_id, Number(row.size_bytes)]), [[other, 13]]);
  await media.releaseImage(value, org);
  assert.equal(await f.usage(), 0);
});

test("inline reclamation excludes pending, failed, website-managed and Blob-owned ledger rows", async t => {
  const f = await fixture(t);
  const value = inline("protected bookkeeping");
  await f.query(`INSERT INTO image_uploads(organization_id,url,size_bytes,state,website_id,blob_pathname,mime,width,height) VALUES
    ($1,$2,1,'reserved',NULL,NULL,NULL,NULL,NULL),($1,$2,2,'failed',NULL,NULL,NULL,NULL,NULL),
    ($1,$2,3,'ready','primary','website-media/owned.webp','image/webp',80,50),
    ($1,$2,4,'ready',NULL,'legacy-media/owned.webp','image/webp',80,50),
    ($1,$2,5,'ready',NULL,NULL,NULL,NULL,NULL)`, [org, value]);
  await f.query("UPDATE infrastructure_accounts SET storage_used_bytes=15 WHERE organization_id=$1", [org]);
  const media = api(f.query);
  await media.releaseImage(value, org);
  assert.equal(await f.usage(), 10);
  assert.deepEqual((await f.query("SELECT size_bytes FROM image_uploads ORDER BY size_bytes")).map(row => Number(row.size_bytes)), [1, 2, 3, 4]);
});
