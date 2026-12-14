import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./fixtures/lifecycle-db.mjs";
import * as subdomains from "../src/lib/subdomain.ts";

const org = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const site = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ownerId = "cccccccc-cccc-cccc-cccc-cccccccccccc";
function fixture() {
  const actor = { id: ownerId, role: "owner", disabled: false };
  const state = { claims: [], renames: [], revalidated: [], queries: [], fail: false };
  const actions = load("src/lib/actions/admin-website-address-actions.ts", {
    "next/cache": { revalidatePath: (...args) => state.revalidated.push(args) },
    "@/lib/admin-session": { requireAdminSession: async () => actor },
    "@/lib/security/auth-rate-limit": { authRateLimit: async () => {} },
    "@/lib/subdomain": subdomains,
    "@/lib/custom/service": { query: async (sql, params) => {
      state.queries.push([sql, params]);
      if (sql.includes("website_subdomains")) return state.claims;
      if (sql.includes("UNION ALL")) return [{ id: "primary", name: "Bloom Health", subdomain: "", published: false }, { id: site, name: "Bloom Health", subdomain: "bloom", published: true }];
      return [{ name: "Bloom Health", subdomain: "bloom" }];
    } },
    "@/lib/websites/rename": { renameWebsiteAddress: async (_query, input) => {
      state.renames.push(input);
      if (state.fail) throw Object.assign(Error("duplicate"), { code: "23505" });
      return input;
    } },
  });
  return { actor, state, actions };
}

test("only an active owner may list, check or change customer addresses", async () => {
  for (const role of ["support", "executive_associate", "analyst", "growth_gaming"]) {
    const f = fixture();
    f.actor.role = role;
    await assert.rejects(f.actions.listAdminWebsiteAddressesAction(org), /Only/);
    await assert.rejects(f.actions.checkAdminWebsiteAddressAction(org, site, "bloomhealth"), /Only/);
    assert.equal((await f.actions.renameAdminWebsiteAddressAction({ organizationId: org, siteId: site, subdomain: "bloomhealth", previousSubdomain: "bloom" })).ok, false);
    assert.equal(f.state.queries.length, 0);
    assert.equal(f.state.renames.length, 0);
  }
  const f = fixture();
  f.actor.disabled = true;
  await assert.rejects(f.actions.listAdminWebsiteAddressesAction(org), /Only/);
});

test("owner list includes primary empty address and additional site without malformed URLs", async () => {
  const f = fixture();
  const rows = await f.actions.listAdminWebsiteAddressesAction(org);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].subdomain, "");
  assert.equal(rows[1].id, site);
  assert.equal(rows[1].published, true);
  await assert.rejects(f.actions.listAdminWebsiteAddressesAction("bad-id"), /not found/);
});

test("availability prevents claiming another identity and confirms suggestion candidates server-side", async () => {
  const f = fixture();
  f.state.claims = [{ subdomain: "bloomhealth", organization_id: org, site_id: "different-site" }, { subdomain: "bloomhealthng", organization_id: org, site_id: null }];
  const result = await f.actions.checkAdminWebsiteAddressAction(org, site, "BLOOMHEALTH");
  assert.equal(result.available, false);
  assert.ok(!result.suggestions.includes("bloomhealthng"));
  assert.ok(result.suggestions.includes("bloomhealthonline"));
  f.state.claims = [{ subdomain: "bloomhealth", organization_id: org, site_id: site }];
  assert.equal((await f.actions.checkAdminWebsiteAddressAction(org, site, "bloomhealth")).available, true);
  f.state.claims[0].site_id = null;
  assert.equal((await f.actions.checkAdminWebsiteAddressAction(org, "primary", "bloomhealth")).available, true);
  assert.equal((await f.actions.checkAdminWebsiteAddressAction(org, site, "admin")).available, false);
});

test("rename delegates atomic authority check, preserves identities and invalidates both hosts", async () => {
  const f = fixture();
  const result = await f.actions.renameAdminWebsiteAddressAction({ organizationId: org, siteId: site, subdomain: "bloomhealth", previousSubdomain: "bloom" });
  assert.deepEqual(result, { ok: true, subdomain: "bloomhealth" });
  assert.equal(f.state.renames[0].admin, true);
  assert.equal(f.state.renames[0].actorId, ownerId);
  assert.equal(f.state.renames[0].siteId, site);
  assert.deepEqual(f.state.revalidated, [["/admin"], ["/business/website"], ["/sites/bloom", "layout"], ["/sites/bloomhealth", "layout"]]);
  f.state.fail = true;
  f.state.revalidated.length = 0;
  const failed = await f.actions.renameAdminWebsiteAddressAction({ organizationId: org, siteId: site, subdomain: "bloomhealth", previousSubdomain: "bloom" });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /just taken/);
  assert.equal(f.state.revalidated.length, 0);
});

test("admin entry point only grants the owner and reuses a single shared rename form", () => {
  const page = readFileSync("src/app/admin/(command)/page.tsx", "utf8");
  const table = readFileSync("src/components/admin/business-table.tsx", "utf8");
  const ui = readFileSync("src/components/admin/business-addresses.tsx", "utf8");
  assert.match(page, /canRenameAddresses=\{actor\.role === "owner"\}/);
  assert.match(table, /canRenameAddresses && <BusinessAddresses/);
  assert.match(ui, /<RenameAddressForm/);
  assert.match(ui, /checkAddress=\{checkAddress\}/);
  assert.match(ui, /renameAddress=\{renameAddress\}/);
});
