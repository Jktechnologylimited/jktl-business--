import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { load } from "./fixtures/lifecycle-db.mjs";

const model = load("src/lib/seasonal-appearance.ts");
const migration = readFileSync(new URL("../migrations/081_seasonal_appearance.sql", import.meta.url), "utf8");

test("automatic decorations respect Nigeria midnight, Christmas, moving Easter dates and explicit Off", () => {
  const resolve = (mode, date) => model.resolveSeason(mode, new Date(date));
  assert.equal(resolve("auto", "2026-11-30T22:59:59Z"), "off");
  assert.equal(resolve("auto", "2026-11-30T23:00:00Z"), "christmas");
  assert.equal(resolve("auto", "2026-12-31T22:59:59Z"), "christmas");
  assert.equal(resolve("auto", "2026-12-31T23:00:00Z"), "off");
  for (const [date, expected] of [
    ["2026-03-28T12:00:00Z", "off"], ["2026-03-29T12:00:00Z", "easter"],
    ["2026-04-05T12:00:00Z", "easter"], ["2026-04-06T12:00:00Z", "easter"],
    ["2026-04-07T12:00:00Z", "off"], ["2027-03-28T12:00:00Z", "easter"],
    ["2028-04-16T12:00:00Z", "easter"], ["2038-04-25T12:00:00Z", "easter"],
  ]) assert.equal(resolve("auto", date), expected, date);
  assert.equal(resolve("off", "2026-12-25T12:00:00Z"), "off");
  assert.equal(resolve("off", "2026-04-05T12:00:00Z"), "off");
  assert.equal(resolve("easter", "2026-12-25T12:00:00Z"), "easter");
  assert.equal(resolve("christmas", "2026-06-01T12:00:00Z"), "christmas");
  assert.equal(resolve("auto", "invalid-date"), "off");
});

test("legacy or malformed public configuration cannot enable unrecognised artwork", () => {
  for (const value of [null, undefined, {}, { main: "auto", business: "<script>" }]) {
    assert.deepEqual(model.parsePublicAppearance(value), { main: "off", business: "off" });
  }
  assert.deepEqual(model.parsePublicAppearance({ main: "christmas", business: "easter", updated_by: "private" }), { main: "christmas", business: "easter" });
});

test("authorised settings persist, Off survives migration reruns, and unauthorised/stale/invalid writes cannot change them", async () => {
  const db = new PGlite();
  const invalidations = [], actor = { id: "test-owner", denied: false };
  const q = async (sql, params = []) => (await db.query(sql, params)).rows;
  try {
    await db.exec("CREATE TABLE distribution_audit(id serial PRIMARY KEY,actor_id text,event text,detail jsonb);");
    await db.exec(migration);
    const sql = { getSql: () => ({ query: q }) };
    const store = load("src/lib/seasonal-appearance-store.ts", { "server-only": {}, "@/lib/db/client": sql, "./seasonal-appearance": model });
    const actions = load("src/lib/actions/seasonal-appearance-actions.ts", {
      "next/cache": { revalidatePath: path => invalidations.push(path) },
      "@/lib/admin-session": { requireAdminCapability: async capability => {
        assert.equal(capability, "manage_features"); if (actor.denied) throw Error("Forbidden"); return actor;
      } },
      "@/lib/db/client": sql, "@/lib/seasonal-appearance-store": store, "@/lib/seasonal-appearance": model,
    });
    const initial = await store.getAppearanceSettings();
    assert.equal(initial.mainMode, "auto"); assert.equal(initial.businessMode, "auto");
    const save = input => actions.saveSeasonalAppearanceAction(input);
    actor.denied = true;
    assert.equal((await save({ mainMode: "off", businessMode: "off", revision: 1 })).ok, false);
    assert.equal((await store.getAppearanceSettings()).revision, 1);
    actor.denied = false;
    assert.equal((await save({ mainMode: "invalid", businessMode: "off", revision: 1 })).ok, false);
    const changed = await save({ mainMode: "off", businessMode: "easter", revision: 1 });
    assert.equal(changed.ok, true); assert.equal(changed.settings.revision, 2);
    assert.deepEqual(invalidations, ["/api/public/features"]);
    assert.equal((await save({ mainMode: "christmas", businessMode: "christmas", revision: 1 })).ok, false);
    await db.exec(migration);
    const persisted = await store.getAppearanceSettings();
    assert.equal(persisted.mainMode, "off"); assert.equal(persisted.businessMode, "easter"); assert.equal(persisted.revision, 2);
    const audit = await q("SELECT * FROM distribution_audit");
    assert.equal(audit.length, 1); assert.equal(audit[0].event, "PLATFORM_APPEARANCE_CHANGED");
    assert.equal(audit[0].detail.main, "off");
  } finally { await db.close(); }
});

test("the existing public endpoint exposes only display settings and retains CDN caching, CORS and failure behavior", async () => {
  let failed = false, failedFeatures = false;
  const endpoint = load("src/app/api/public/features/route.ts", {
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    "@/lib/custom/service": { query: async () => {
      if (failedFeatures) throw Error("Feature registry unavailable");
      return [{ slug: "domains", show_new: true }];
    } },
    "@/lib/seasonal-appearance-store": { getAppearanceSettings: async () => {
      if (failed) throw Error("Database unavailable");
      return { mainMode: "off", businessMode: "easter", revision: 2, updated_by: "private-owner" };
    } },
    "@/lib/seasonal-appearance": model,
  });
  const response = await endpoint.GET(new Request("https://business.jktl.com.ng/api/public/features", { headers: { Origin: "https://jktl.com.ng" } }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("CDN-Cache-Control"), "public, s-maxage=60");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://jktl.com.ng");
  const body = await response.json();
  assert.deepEqual(body.appearance, { main: "off", business: "easter" });
  assert.equal(body.features[0].show_new, true);
  assert.ok(!JSON.stringify(body).includes("private-owner"));
  failed = true;
  const cosmeticError = await endpoint.GET(new Request("https://business.jktl.com.ng/api/public/features"));
  assert.equal(cosmeticError.status, 200);
  assert.equal(cosmeticError.headers.get("CDN-Cache-Control"), "no-store");
  assert.deepEqual(await cosmeticError.json(), { features: [{ slug: "domains", show_new: true }], appearance: { main: "off", business: "off" } });
  failedFeatures = true;
  const error = await endpoint.GET(new Request("https://business.jktl.com.ng/api/public/features"));
  assert.equal(error.status, 503); assert.equal(error.headers.get("CDN-Cache-Control"), "no-store");
  assert.deepEqual(await error.json(), { features: [] });
});
