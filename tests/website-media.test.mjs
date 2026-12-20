import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import ts from "typescript";
import sharp from "sharp";
import { PGlite } from "@electric-sql/pglite";

const require = createRequire(import.meta.url);
function load(path, deps = {}) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", code)(name => name in deps ? deps[name] : require(name), loaded, loaded.exports);
  return loaded.exports;
}
const model = load("../src/lib/website-media/model.ts");
const store = load("../src/lib/website-media/store.ts", { "server-only": {}, "./model": model });
const image = load("../src/lib/website-media/image.ts", { "server-only": {}, "./model": model });
const org = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const user = "10000000-0000-4000-8000-000000000003";
const outsider = "10000000-0000-4000-8000-000000000004";
const site = "10000000-0000-4000-8000-000000000005";
const foreignSite = "10000000-0000-4000-8000-000000000006";
const actor = { organizationId: org, userId: user };

async function database() {
  const db = new PGlite();
  await db.exec(`CREATE TABLE organizations(id uuid PRIMARY KEY);
    CREATE TABLE organization_members(organization_id uuid,user_id uuid,active boolean,role text);
    CREATE TABLE business_profiles(organization_id uuid PRIMARY KEY,website_deleted_at timestamptz,website_purged_at timestamptz);
    CREATE TABLE business_websites(id uuid PRIMARY KEY,organization_id uuid,deleted_at timestamptz,purged_at timestamptz);
    CREATE TABLE infrastructure_accounts(organization_id uuid PRIMARY KEY,storage_used_bytes bigint NOT NULL DEFAULT 0,storage_limit_bytes bigint NOT NULL DEFAULT 1000);
    CREATE TABLE image_uploads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid NOT NULL REFERENCES organizations(id),url text NOT NULL,size_bytes bigint NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
    INSERT INTO organizations VALUES('${org}'),('${other}');
    INSERT INTO organization_members VALUES('${org}','${user}',true,'owner'),('${other}','${outsider}',true,'owner');
    INSERT INTO business_profiles(organization_id) VALUES('${org}'),('${other}');
    INSERT INTO business_websites(id,organization_id) VALUES('${site}','${org}'),('${foreignSite}','${other}');
    INSERT INTO infrastructure_accounts(organization_id) VALUES('${org}'),('${other}');`);
  const migration = readFileSync(new URL("../migrations/091_website_media.sql", import.meta.url), "utf8");
  await db.exec(migration);
  await db.exec(migration);
  const query = async (text, params = []) => (await db.query(text, params)).rows;
  return { db, query, migration };
}

function reservationInput(sizeBytes = 80, siteId = "primary") {
  const id = randomUUID();
  return { id, pathname: `website-media/${org}/${id}.webp`, sizeBytes, siteId, width: 100, height: 50, alt: "A business photograph", unlimited: false };
}
const hosted = path => `https://mock-store.public.blob.vercel-storage.com/${path}`;
const form = (bytes, siteId = "primary", alt = "Business photo") => {
  const data = new FormData();
  data.set("file", new Blob([bytes], { type: "application/octet-stream" }), "photo.png");
  data.set("siteId", siteId);
  data.set("alt", alt);
  return data;
};

function service(query, blob, overrides = {}) {
  return load("../src/lib/website-media/service.ts", {
    "server-only": {}, "./model": model, "./image": image, "./store": store,
    "@/lib/db/client": { getSql: () => ({ query }) },
    "@/lib/session": { requireSession: async () => actor },
    "@/lib/db/entitlements": { getEntitlement: async () => ({ entitled: false, source: "none" }) },
    "@/lib/security/auth-rate-limit": { authRateLimit: async () => {} },
    "@vercel/blob": blob, ...overrides,
  });
}

test("website media authorization checks active owner/manager, exact tenant and undeleted site", async () => {
  const { db, query } = await database();
  try {
    await store.authorizeWebsiteMedia(query, actor, "primary");
    await store.authorizeWebsiteMedia(query, actor, site);
    await assert.rejects(() => store.authorizeWebsiteMedia(query, actor, foreignSite), /owner or manager/);
    await assert.rejects(() => store.authorizeWebsiteMedia(query, { ...actor, organizationId: other }, "primary"), /owner or manager/);
    await query("UPDATE organization_members SET role='manager' WHERE user_id=$1", [user]);
    await store.authorizeWebsiteMedia(query, actor, site);
    await query("UPDATE organization_members SET role='staff' WHERE user_id=$1", [user]);
    await assert.rejects(() => store.authorizeWebsiteMedia(query, actor, site), /owner or manager/);
    await query("UPDATE organization_members SET role='owner',active=false WHERE user_id=$1", [user]);
    await assert.rejects(() => store.authorizeWebsiteMedia(query, actor, site), /owner or manager/);
    await query("UPDATE organization_members SET active=true WHERE user_id=$1", [user]);
    await query("UPDATE business_profiles SET website_deleted_at=now() WHERE organization_id=$1", [org]);
    await assert.rejects(() => store.authorizeWebsiteMedia(query, actor, "primary"), /available website/);
    await store.authorizeWebsiteMedia(query, actor, site);
    await query("UPDATE business_websites SET purged_at=now() WHERE id=$1", [site]);
    await assert.rejects(() => store.authorizeWebsiteMedia(query, actor, site), /available website/);
    await query("DELETE FROM infrastructure_accounts WHERE organization_id=$1", [other]);
    const otherInput = reservationInput();
    await assert.rejects(() => store.reserveImageUpload(query, { ...otherInput, organizationId: other }), /Storage is not ready/);
  } finally { await db.close(); }
});

test("quota reservation is atomic, honors finite limits and releases failed bytes once", async () => {
  const { db, query, migration } = await database();
  try {
    await query("UPDATE infrastructure_accounts SET storage_limit_bytes=100 WHERE organization_id=$1", [org]);
    const inputs = [reservationInput(80), reservationInput(80)];
    const attempts = await Promise.allSettled(inputs.map(input => store.reserveWebsiteImage(query, actor, input)));
    assert.equal(attempts.filter(r => r.status === "fulfilled").length, 1);
    assert.equal(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes), 80);
    const reservation = attempts.find(r => r.status === "fulfilled").value;
    assert.deepEqual(await store.listWebsiteImages(query, actor, "primary"), []);
    await store.failWebsiteImage(query, reservation);
    await store.releaseFailedReservation(query, reservation);
    await store.releaseFailedReservation(query, reservation);
    assert.equal(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes), 0);
    assert.equal((await query("SELECT state FROM image_uploads"))[0].state, "failed");
    await assert.rejects(() => store.reserveWebsiteImage(query, actor, { ...reservationInput(150), limitBytes: 120 }), /allowance is full/);
    const unlimited = await store.reserveWebsiteImage(query, actor, { ...reservationInput(150), unlimited: true });
    const ready = await store.finishWebsiteImage(query, actor, "primary", unlimited.id, hosted(unlimited.pathname));
    assert.equal(ready.width, 100);
    assert.equal((await store.listWebsiteImages(query, actor, "primary")).length, 1);
    assert.equal((await store.listWebsiteImages(query, actor, site)).length, 0);
    assert.equal(await store.failWebsiteImage(query, unlimited), false);
    await store.releaseFailedReservation(query, unlimited);
    assert.equal(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes), 150);
    const legacy = "data:image/png;base64," + "a".repeat(10000);
    await query("INSERT INTO image_uploads(organization_id,url,size_bytes) VALUES($1,$2,9)", [org, legacy]);
    await db.exec(migration);
    assert.equal((await query("SELECT url,state,website_id FROM image_uploads WHERE url=$1", [legacy]))[0].url, legacy);
  } finally { await db.close(); }
});

test("an unknown database response after finalization never deletes a ready image", async () => {
  const { db, query } = await database();
  const oldToken = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = "mock-token";
  try {
    const png = await sharp({ create: { width: 30, height: 20, channels: 3, background: "orange" } }).png().toBuffer();
    let deleted = false;
    const losingResponseQuery = async (text, params = []) => {
      const rows = await query(text, params);
      if (text.startsWith("UPDATE image_uploads SET url=")) throw Error("Response lost after commit");
      return rows;
    };
    const api = service(losingResponseQuery, {
      put: async pathname => ({ pathname, url: hosted(pathname) }),
      del: async () => { deleted = true; },
    });
    await assert.rejects(() => api.uploadWebsiteImage(form(png)), /could not be confirmed/);
    assert.equal(deleted, false);
    assert.equal((await store.listWebsiteImages(query, actor, "primary")).length, 1);
    assert.ok(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes) > 0);
  } finally {
    if (oldToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = oldToken;
    await db.close();
  }
});

test("image decoding verifies bytes, limits dimensions, rotates EXIF and produces metadata-free WebP", async () => {
  const jpeg = await sharp({ create: { width: 100, height: 50, channels: 3, background: "red" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const rotated = await image.optimizeWebsiteImage(new Blob([jpeg], { type: "image/png" }));
  assert.equal(rotated.width, 50);
  assert.equal(rotated.height, 100);
  const metadata = await sharp(rotated.bytes).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.orientation, undefined);
  const png = await sharp({ create: { width: 3000, height: 1000, channels: 4, background: "blue" } }).png().toBuffer();
  const resized = await image.optimizeWebsiteImage(new Blob([png]));
  assert.deepEqual([resized.width, resized.height], [2400, 800]);
  await image.optimizeWebsiteImage(new Blob([resized.bytes]));
  await assert.rejects(() => image.optimizeWebsiteImage(new Blob(["<svg onload='alert(1)'/>"])), /valid JPG/);
  await assert.rejects(() => image.optimizeWebsiteImage(new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])])), /could not be read/);
  await assert.rejects(() => image.optimizeWebsiteImage(new Blob([Buffer.alloc(model.MAX_WEBSITE_IMAGE_BYTES + 1)])), /up to 3 MB/);
  const wide = await sharp({ create: { width: 12001, height: 1, channels: 3, background: "black" } }).png().toBuffer();
  await assert.rejects(() => image.optimizeWebsiteImage(new Blob([wide])), /12,000 pixels/);
  assert.throws(() => model.websiteId("bad-site"), /valid website/);
  assert.throws(() => model.imageAlt("x".repeat(201)), /200 characters/);
  assert.throws(() => model.imageAlt("<img>"), /plain image description/);
});

test("upload service uses mocked Blob, exact byte accounting and server-only storage configuration", async () => {
  const { db, query } = await database();
  const oldToken = process.env.BLOB_READ_WRITE_TOKEN;
  try {
    const png = await sharp({ create: { width: 90, height: 60, channels: 3, background: "green" } }).png().toBuffer();
    const uploads = [];
    const blob = {
      put: async (pathname, bytes, options) => {
        uploads.push({ pathname, bytes, options });
        return { pathname, url: hosted(pathname) };
      },
      del: async () => assert.fail("Ready media must not be deleted"),
    };
    const api = service(query, blob);
    delete process.env.BLOB_READ_WRITE_TOKEN;
    await assert.rejects(() => api.uploadWebsiteImage(form(png)), /storage is temporarily unavailable/);
    assert.equal((await query("SELECT * FROM image_uploads")).length, 0);
    process.env.BLOB_READ_WRITE_TOKEN = "mock-token-never-sent";
    const first = await api.uploadWebsiteImage(form(png, "primary", " Front entrance "));
    const second = await api.uploadWebsiteImage(form(png, site));
    assert.notEqual(first.id, second.id);
    assert.equal(first.alt, "Front entrance");
    assert.equal(first.mime, "image/webp");
    assert.equal(uploads[0].options.contentType, "image/webp");
    assert.equal(uploads[0].options.addRandomSuffix, false);
    assert.equal((await sharp(uploads[0].bytes).metadata()).format, "webp");
    assert.equal(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes), uploads.reduce((sum, upload) => sum + upload.bytes.length, 0));
    assert.deepEqual((await api.availableWebsiteImages("primary")).map(i => i.id), [first.id]);
    await assert.rejects(() => api.uploadWebsiteImage(form(png, foreignSite)), /owner or manager/);
    assert.equal(uploads.length, 2);
    await query("UPDATE infrastructure_accounts SET storage_limit_bytes=1 WHERE organization_id=$1", [org]);
    const plan = service(query, blob, {
      "@/lib/db/entitlements": { getEntitlement: async () => ({ entitled: true, source: "website_plan", storageBytes: 1 }) },
    });
    await assert.rejects(() => plan.uploadWebsiteImage(form(png)), /allowance is full/);
    assert.equal(uploads.length, 2);
    for (const source of ["legacy_plan", "receptionist"]) {
      const grandfathered = service(query, blob, {
        "@/lib/db/entitlements": { getEntitlement: async () => ({ entitled: true, source }) },
      });
      await grandfathered.uploadWebsiteImage(form(png));
    }
    assert.equal(uploads.length, 4);
    const action = load("../src/lib/actions/website-media-actions.ts", {
      "@/lib/website-media/service": api, "@/lib/website-media/model": model,
    });
    const bad = await action.uploadWebsiteImageAction(form(png, "forged-id"));
    assert.equal(bad.ok, false);
    assert.match(bad.error, /valid website/);
    assert.ok((await action.listWebsiteImagesAction("primary")).data.some(item => item.id === first.id));
  } finally {
    if (oldToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = oldToken;
    await db.close();
  }
});

test("unknown uploads retain quota until their lease, then cleanup safely releases failed bytes", async () => {
  const { db, query } = await database();
  const oldToken = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = "mock-token";
  try {
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: "white" } }).png().toBuffer();
    let cleanupFails = false;
    const deleted = [];
    const api = service(query, {
      put: async () => { throw Error("Mock provider failure"); },
      del: async pathname => { if (cleanupFails) throw Error("Mock deletion failure"); deleted.push(pathname); },
    });
    await assert.rejects(() => api.uploadWebsiteImage(form(png)), /could not be confirmed/);
    assert.equal(deleted.length, 0);
    assert.ok(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes) > 0);
    assert.deepEqual(await api.cleanupWebsiteMediaReservations(), { cleaned: 0, pending: 0 });
    await query("UPDATE image_uploads SET reservation_expires_at=now()-interval '1 second' WHERE state='failed'");
    assert.deepEqual(await api.cleanupWebsiteMediaReservations(), { cleaned: 1, pending: 0 });
    assert.equal(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes), 0);
    assert.match(deleted[0], new RegExp(`^website-media/${org}/[a-f0-9-]+\\.webp$`));
    cleanupFails = true;
    await assert.rejects(() => api.uploadWebsiteImage(form(png)), /could not be confirmed/);
    await query("UPDATE image_uploads SET reservation_expires_at=now()-interval '1 second' WHERE state='failed'");
    assert.deepEqual(await api.cleanupWebsiteMediaReservations(), { cleaned: 0, pending: 1 });
    assert.ok(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes) > 0);
    cleanupFails = false;
    assert.deepEqual(await api.cleanupWebsiteMediaReservations(), { cleaned: 1, pending: 0 });
    assert.equal(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes), 0);
    const interrupted = await store.reserveWebsiteImage(query, actor, reservationInput(25));
    const active = await store.reserveWebsiteImage(query, actor, reservationInput(30));
    const ready = await store.reserveWebsiteImage(query, actor, reservationInput(35));
    await store.finishWebsiteImage(query, actor, "primary", ready.id, hosted(ready.pathname));
    await query("UPDATE image_uploads SET reservation_expires_at=now()-interval '1 second' WHERE id=$1", [interrupted.id]);
    assert.deepEqual(await api.cleanupWebsiteMediaReservations(), { cleaned: 1, pending: 0 });
    await assert.rejects(() => store.finishWebsiteImage(query, actor, "primary", interrupted.id, hosted(interrupted.pathname)), /no longer available/);
    assert.ok(!deleted.includes(active.pathname));
    assert.ok(!deleted.includes(ready.pathname));
    assert.equal(Number((await query("SELECT storage_used_bytes FROM infrastructure_accounts WHERE organization_id=$1", [org]))[0].storage_used_bytes), 65);
  } finally {
    if (oldToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = oldToken;
    await db.close();
  }
});
