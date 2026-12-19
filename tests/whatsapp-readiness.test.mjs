import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";

const require = createRequire(import.meta.url);
function load(file, deps = {}) {
  const code = ts.transpileModule(readFileSync(new URL("../" + file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = { exports: {} };
  new Function("require", "module", "exports", code)(name => name in deps ? deps[name] : require(name), m, m.exports);
  return m.exports;
}
const model = load("src/lib/whatsapp/readiness-model.ts");
const store = load("src/lib/whatsapp/readiness-store.ts", { "./readiness-model": model });
const setup = revision => ({ businessAccountId: "123456789012345", phoneNumberId: "987654321098765", revision, authorized: true });

test("WhatsApp readiness accepts optional non-secret IDs but rejects credentials, invalid IDs and absent authorization", () => {
  assert.deepEqual(model.parseWhatsappSetup(setup(0)), setup(0));
  assert.equal(model.parseWhatsappSetup({ ...setup(0), businessAccountId: "", phoneNumberId: "" }).phoneNumberId, "");
  assert.throws(() => model.parseWhatsappSetup({ ...setup(0), accessToken: "fixture-not-a-token" }), /credentials/);
  assert.throws(() => model.parseWhatsappSetup({ ...setup(0), businessAccountId: "https://example.test/12345" }), /numeric/);
  assert.throws(() => model.parseWhatsappSetup({ ...setup(0), authorized: false }), /authorized/);
  assert.throws(() => model.parseWhatsappSetup({ ...setup(0), revision: -1 }), /Reload/);
});

test("enabling feature flags alone never turns an unverified Meta connection into a working sender", () => {
  for (const whatsappAutomation of [true, false]) for (const whatsappAi of [true, false]) {
    const state = model.automationReadiness({ whatsappAutomation, whatsappAi });
    assert.equal(state.connected, false);
    assert.equal(state.canSendMessages, false);
    assert.equal(state.aiRepliesEnabled, false);
  }
  assert.equal(model.whatsappConnectionInfo({ state: "connected" }).state, "not_requested");
});

test("tenant-scoped setup intent enforces owner authorization, revisions, audited disconnect and no ownership claims", async () => {
  const db = new PGlite(), q = async (sql, params = []) => (await db.query(sql, params)).rows;
  const org1 = randomUUID(), org2 = randomUUID(), owner1 = randomUUID(), owner2 = randomUUID(), manager = randomUUID();
  try {
    await db.exec("CREATE TABLE organizations(id uuid PRIMARY KEY); CREATE TABLE users(id uuid PRIMARY KEY); CREATE TABLE organization_members(organization_id uuid,user_id uuid,role text,active boolean);");
    await q("INSERT INTO organizations VALUES($1),($2)", [org1, org2]);
    await q("INSERT INTO users VALUES($1),($2),($3)", [owner1, owner2, manager]);
    await q("INSERT INTO organization_members VALUES($1,$2,'owner',true),($3,$4,'owner',true),($1,$5,'manager',true)", [org1, owner1, org2, owner2, manager]);
    const migration = readFileSync(new URL("../migrations/090_whatsapp_connection_readiness.sql", import.meta.url), "utf8");
    await db.exec(migration);
    const first = { organizationId: org1, userId: owner1 }, second = { organizationId: org2, userId: owner2 };
    assert.equal((await store.readWhatsappConnection(q, first)).state, "not_requested");
    await assert.rejects(() => store.requestWhatsappConnection(q, { organizationId: org1, userId: owner2 }, setup(0)), /Reload/);
    await assert.rejects(() => store.requestWhatsappConnection(q, { organizationId: org1, userId: manager }, setup(0)), /Reload/);
    const saved = await store.requestWhatsappConnection(q, first, setup(0));
    assert.equal(saved.state, "pending_setup");
    assert.equal(saved.revision, 1);
    await assert.rejects(() => store.requestWhatsappConnection(q, first, setup(0)), /Reload/);
    const updated = await store.requestWhatsappConnection(q, first, { ...setup(1), phoneNumberId: "55555555555555" });
    assert.equal(updated.revision, 2);
    assert.equal(updated.phoneNumberId, "55555555555555");
    await assert.rejects(() => store.readWhatsappConnection(q, { organizationId: org1, userId: owner2 }), /Only/);
    // Unverified IDs cannot reserve a phone number or authorize sending for either tenant.
    assert.equal((await store.requestWhatsappConnection(q, second, setup(0))).state, "pending_setup");
    await assert.rejects(() => store.disconnectWhatsappConnection(q, { organizationId: org1, userId: owner2 }, 2), /Reload/);
    await assert.rejects(() => store.disconnectWhatsappConnection(q, first, 1), /Reload/);
    const disconnected = await store.disconnectWhatsappConnection(q, first, 2);
    assert.equal(disconnected.state, "disconnected");
    assert.equal(disconnected.businessAccountId, "");
    assert.equal(disconnected.phoneNumberId, "");
    assert.equal((await store.readWhatsappConnection(q, second)).state, "pending_setup");
    const events = await q("SELECT event FROM whatsapp_connection_audit WHERE organization_id=$1 ORDER BY id", [org1]);
    assert.deepEqual(events.map(row => row.event), ["SETUP_REQUESTED", "SETUP_REQUESTED", "DISCONNECTED"]);
    const reconnect = await store.requestWhatsappConnection(q, first, setup(disconnected.revision));
    assert.equal(reconnect.state, "pending_setup");
    await db.exec(migration); // Reapplying a migration must not reconnect or reset anything.
    assert.equal((await store.readWhatsappConnection(q, first)).revision, reconnect.revision);
    await q("UPDATE organization_members SET active=false WHERE organization_id=$1 AND user_id=$2", [org1, owner1]);
    await assert.rejects(() => store.requestWhatsappConnection(q, first, setup(reconnect.revision)), /Reload/);
    await assert.rejects(() => store.readWhatsappConnection(q, first), /Only/);
    const columns = await q("SELECT column_name FROM information_schema.columns WHERE table_name='whatsapp_connection_requests'");
    assert.equal(columns.some(row => /token|secret|credential/.test(row.column_name)), false);
  } finally { await db.close(); }
});
