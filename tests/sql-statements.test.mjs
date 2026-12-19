import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  splitSqlStatements,
  applyMigrationBatch,
} from "../scripts/sql-statements.mjs";
test("preserves SQL function bodies, literals, identifiers and nested comments", () => {
  const script = `-- semicolon ;\nCREATE FUNCTION example() RETURNS void AS $body$ BEGIN PERFORM ';'; PERFORM 2; END $body$ LANGUAGE plpgsql; /* outer ; /* inner ; */ end */ SELECT 'it''s; safe', "quoted;name", E'escaped\\';text'; SELECT 3;`;
  const parts = splitSqlStatements(script);
  assert.equal(parts.length, 3);
  assert.match(parts[0], /PERFORM 2; END \$body\$/);
  assert.match(parts[1], /inner ;/);
  assert.equal(parts[2], "SELECT 3");
  assert.deepEqual(splitSqlStatements("SELECT $1; SELECT $$a;b$$;"), [
    "SELECT $1",
    "SELECT $$a;b$$",
  ]);
  for (const s of ["SELECT 'bad", "SELECT $$bad", "/* unclosed"])
    assert.throws(() => splitSqlStatements(s));
});
test("prepares all statements before submitting one atomic batch", async () => {
  let calls = 0;
  const sql = {
    query: (statement, params) => ({ statement, params }),
    transaction: async (entries) => {
      calls++;
      assert.equal(entries.length, 2);
      assert.match(entries[0].statement, /BEGIN RETURN; END/);
    },
  };
  await applyMigrationBatch(sql, [
    "CREATE FUNCTION f() RETURNS void AS $$ BEGIN RETURN; END $$ LANGUAGE plpgsql;",
    "SELECT 1;",
  ]);
  assert.equal(calls, 1);
  await assert.rejects(applyMigrationBatch(sql, ["SELECT $$broken"]));
  assert.equal(calls, 1);
});

const migrationsDirectory = new URL("../migrations/", import.meta.url);
function prebuildMigrations() {
  const script = readFileSync(new URL("../scripts/prepare-website-templates.mjs", import.meta.url), "utf8");
  return [...script.matchAll(/"(\d{3}_[^"\n]+\.sql)"/g)].map(match => match[1]);
}
test("the deployment manifest includes every additive platform migration once and in order", () => {
  const expected = readdirSync(migrationsDirectory).filter(name => /^\d{3}_.+\.sql$/.test(name) && Number(name.slice(0, 3)) >= 29).sort();
  assert.deepEqual(prebuildMigrations(), expected);
});

test("the exact prebuild batch installs lifecycle and WhatsApp schema atomically and replays without changing existing sites or subscriptions", async () => {
  const db = new PGlite();
  const org = "10000000-0000-4000-8000-000000000111";
  const readMigration = name => readFileSync(new URL(name, migrationsDirectory), "utf8").replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/g, "");
  const schemaBeforeRelease = readdirSync(migrationsDirectory).filter(name => /^\d{3}_.+\.sql$/.test(name) && Number(name.slice(0, 3)) <= 87).sort();
  try {
    for (const name of schemaBeforeRelease) await db.exec(readMigration(name));
    await db.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Release fixture','release-fixture')", [org]);
    await db.query("INSERT INTO business_profiles(organization_id,display_name,subdomain,published,website_template_id,website_document) VALUES($1,'Release fixture','release-fixture',true,'law-firm','{\"headline\":\"Keep saved client content\"}')", [org]);
    await db.query("INSERT INTO business_websites(organization_id,name,subdomain,template_id,document,published) VALUES($1,'Second site','release-second','law-firm','{\"headline\":\"Independent content\"}',true)", [org]);
    await db.query("INSERT INTO website_plan_subscriptions(organization_id,plan_id,interval,status,period_end,first_paid_at,last_paid_at,provider_plan_code) VALUES($1,'business','yearly','active',now()+interval '1 year',now(),now(),'fixture-plan')", [org]);
    const snapshot = async () => ({
      primary: (await db.query("SELECT organization_id,subdomain,published,website_template_id,website_document,website_revision FROM business_profiles WHERE organization_id=$1", [org])).rows,
      additional: (await db.query("SELECT id,organization_id,name,subdomain,template_id,document,published,revision FROM business_websites WHERE organization_id=$1", [org])).rows,
      subscription: (await db.query("SELECT * FROM website_plan_subscriptions WHERE organization_id=$1", [org])).rows,
    });
    const before = await snapshot();
    let transactions = 0;
    const sql = {
      query: (statement, params) => ({ statement, params }),
      transaction: async entries => {
        transactions++;
        await db.transaction(async tx => { for (const entry of entries) await tx.query(entry.statement, entry.params); });
      },
    };
    const scripts = prebuildMigrations().map(readMigration);
    await applyMigrationBatch(sql, scripts);
    await applyMigrationBatch(sql, scripts);
    assert.equal(transactions, 2);
    assert.deepEqual(await snapshot(), before);
    const columns = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='business_websites' AND column_name IN('deleted_at','deleted_by','scheduled_purge_at','purged_at')")).rows;
    assert.equal(columns.length, 4);
    assert.equal((await db.query("SELECT count(*)::int n FROM whatsapp_connection_requests")).rows[0].n, 0);
    assert.equal((await db.query("SELECT count(*)::int n FROM website_lifecycle_events")).rows[0].n, 0);
    assert.equal((await db.query("SELECT count(*)::int n FROM pg_trigger WHERE tgname='website_lifecycle_guard' AND NOT tgisinternal")).rows[0].n, 2);
  } finally { await db.close(); }
});
