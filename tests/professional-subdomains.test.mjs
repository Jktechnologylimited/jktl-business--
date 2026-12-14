import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { load } from "./fixtures/lifecycle-db.mjs";
import * as subdomains from "../src/lib/subdomain.ts";

const ids = {
  org: "11111111-1111-4111-8111-111111111111",
  otherOrg: "22222222-2222-4222-8222-222222222222",
  emptyOrg: "33333333-3333-4333-8333-333333333333",
  legacyOrg: "44444444-4444-4444-8444-444444444444",
  reservedOrg: "55555555-5555-4555-8555-555555555555",
  demoOrg: "12121212-1212-4212-8212-121212121212",
  owner: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  otherOwner: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  manager: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  inactiveOwner: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  staff: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  site: "66666666-6666-4666-8666-666666666666",
  otherSite: "77777777-7777-4777-8777-777777777777",
  admin: "88888888-8888-4888-8888-888888888888",
  developer: "99999999-9999-4999-8999-999999999999",
  disabledAdmin: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
};
const legacyAddress = "established-business-address-longer-than-thirty-characters";
const migration = (name) =>
  readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");
const migrate = (db) =>
  db.exec(migration("086_professional_subdomains.sql"));

async function fixture({ includeDemo = false } = {}) {
  const db = new PGlite();
  const q = async (sql, values = []) => (await db.query(sql, values)).rows;
  try {
    await db.exec(`
      CREATE TABLE organizations(id uuid PRIMARY KEY, name text, slug text UNIQUE);
      CREATE TABLE organization_members(organization_id uuid, user_id uuid, role text, active boolean);
      CREATE TABLE admin_users(id uuid PRIMARY KEY, role text, disabled_at timestamptz);
      CREATE TABLE business_profiles(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid UNIQUE REFERENCES organizations(id),
        display_name text, subdomain text UNIQUE, published boolean DEFAULT false,
        website_template_id text, website_document jsonb,
        website_revision integer DEFAULT 0,
        custom_domain text DEFAULT '', custom_domain_verified boolean DEFAULT false,
        theme_color text, logo_url text
      );
      CREATE TABLE website_metric_events(
        organization_id uuid, event_id uuid, template_id text,
        page_kind text, event_type text, created_at timestamptz DEFAULT now(),
        UNIQUE(organization_id,event_id)
      );
      CREATE TABLE website_plan_subscriptions(
        organization_id uuid, plan_id text, period_end timestamptz, provider_subscription_id text
      );
    `);
    for (const [organizationId, slug, address] of [
      [ids.org, "original-account", "original"],
      [ids.otherOrg, "competitor-account", "competitor"],
      [ids.emptyOrg, "empty-account", ""],
      [ids.legacyOrg, "legacy-account", legacyAddress],
      [ids.reservedOrg, "reserved-account", "admin"],
      ...(includeDemo ? [[ids.demoOrg, "established-demo-account", "demo"]] : []),
    ]) {
      await q("INSERT INTO organizations VALUES($1,$2,$3)", [
        organizationId,
        `Business ${slug}`,
        slug,
      ]);
      await q(
        `INSERT INTO business_profiles(
          organization_id,display_name,subdomain,published,website_template_id,
          website_document,website_revision,custom_domain,custom_domain_verified,
          theme_color,logo_url
        ) VALUES($1,$2,$3,true,'law-firm',$4::jsonb,7,$5,true,'#123456','https://cdn.example.test/logo.png')`,
        [
          organizationId,
          `Published ${slug}`,
          address,
          JSON.stringify({ brandName: slug, pages: [{ title: "Kept content" }] }),
          `${slug}.example.test`,
        ],
      );
      await q(
        "INSERT INTO organization_members VALUES($1,$2,'owner',true)",
        [organizationId, organizationId === ids.otherOrg ? ids.otherOwner : ids.owner],
      );
    }
    await q(
      `INSERT INTO organization_members VALUES($1,$2,'manager',true),($1,$3,'owner',false),($1,$4,'staff',true)`,
      [ids.org, ids.manager, ids.inactiveOwner, ids.staff],
    );
    await q(
      `INSERT INTO admin_users VALUES($1,'owner',NULL),($2,'developer',NULL),($3,'owner',now())`,
      [ids.admin, ids.developer, ids.disabledAdmin],
    );
    await db.exec(migration("073_multiple_websites.sql"));
    for (const [siteId, organizationId, address] of [
      [ids.site, ids.org, "campaign"],
      [ids.otherSite, ids.otherOrg, "other-site"],
    ]) {
      await q(
        `INSERT INTO business_websites(id,organization_id,name,subdomain,template_id,document,revision,published)
         VALUES($1,$2,'Independent campaign',$3,'blank-landing',$4::jsonb,4,true)`,
        [siteId, organizationId, address, JSON.stringify({ headline: "Keep this campaign", pages: ["home", "contact"] })],
      );
    }
    await q(
      `INSERT INTO website_plan_subscriptions VALUES($1,'business-yearly',now()+interval '1 year','subscription-preserved')`,
      [ids.org],
    );
    await q(
      `INSERT INTO website_metric_events(organization_id,event_id,template_id,page_kind,event_type,site_id,subdomain)
       VALUES($1,gen_random_uuid(),'law-firm','website','view',NULL,'original'),
             ($1,gen_random_uuid(),'blank-landing','website','view',$2,'campaign')`,
      [ids.org, ids.site],
    );
    const beforeMigration = await snapshot(q);
    await migrate(db);
    const { renameWebsiteAddress } = load("src/lib/websites/rename.ts", {
      "@/lib/subdomain": subdomains,
    });
    const rename = (input) =>
      renameWebsiteAddress(q, {
        organizationId: ids.org,
        siteId: "primary",
        actorId: ids.owner,
        ...input,
      });
    return { db, q, rename, beforeMigration };
  } catch (error) {
    await db.close();
    throw error;
  }
}

async function snapshot(q) {
  const [profiles, sites, organizations, subscriptions, metrics] = await Promise.all([
    q("SELECT * FROM business_profiles ORDER BY organization_id"),
    q("SELECT * FROM business_websites ORDER BY id"),
    q("SELECT * FROM organizations ORDER BY id"),
    q("SELECT * FROM website_plan_subscriptions ORDER BY organization_id"),
    q("SELECT * FROM website_metric_events ORDER BY event_id"),
  ]);
  return { profiles, sites, organizations, subscriptions, metrics };
}

const reservations = (q) =>
  q("SELECT subdomain,organization_id,site_id,is_alias,created_at FROM website_subdomains ORDER BY subdomain");
const uniqueViolation = (error) => error.code === "23505";

test("reservation migration replays without rewriting legacy sites or losing aliases", async () => {
  const f = await fixture({ includeDemo: true });
  try {
    assert.deepEqual(await snapshot(f.q), f.beforeMigration);
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [ids.legacyOrg]))[0].subdomain, legacyAddress);
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [ids.reservedOrg]))[0].subdomain, "admin");
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [ids.demoOrg]))[0].subdomain, "demo");
    await assert.rejects(f.q("INSERT INTO business_websites(organization_id,name,subdomain,template_id,document) VALUES($1,'Reserved demo','demo','law-firm','{}')", [ids.org]), error => error.code === "23514");
    await f.rename({ previousSubdomain: "original", subdomain: "professional" });
    await f.rename({ siteId: ids.site, previousSubdomain: "campaign", subdomain: "campaign-pro" });
    const names = await reservations(f.q);
    await migrate(f.db);
    await f.db.exec(migration("073_multiple_websites.sql"));
    await migrate(f.db);
    assert.deepEqual(await reservations(f.q), names);
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [ids.demoOrg]))[0].subdomain, "demo");
    assert.deepEqual(
      await f.q("SELECT subdomain,organization_id,site_id FROM website_subdomain_aliases ORDER BY subdomain"),
      [
        { subdomain: "campaign", organization_id: ids.org, site_id: ids.site },
        { subdomain: "original", organization_id: ids.org, site_id: null },
      ],
    );
    assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains WHERE subdomain=''") )[0].n, 0);
  } finally {
    await f.db.close();
  }
});

test("primary sites, additional sites and historical aliases reserve one namespace", async () => {
  const f = await fixture();
  try {
    await f.rename({ previousSubdomain: "original", subdomain: "professional" });
    await f.rename({ siteId: ids.site, previousSubdomain: "campaign", subdomain: "campaign-pro" });
    for (const address of ["original", "professional", "campaign", "campaign-pro"]) {
      await assert.rejects(
        f.q("UPDATE business_profiles SET subdomain=$1 WHERE organization_id=$2", [address, ids.otherOrg]),
        uniqueViolation,
      );
      await assert.rejects(
        f.q("UPDATE business_websites SET subdomain=$1 WHERE id=$2", [address, ids.otherSite]),
        uniqueViolation,
      );
      await assert.rejects(
        f.q("INSERT INTO business_websites(organization_id,name,subdomain,template_id,document) VALUES($1,'Collision',$2,'law-firm','{}')", [ids.otherOrg, address]),
        uniqueViolation,
      );
    }
    for (const address of ["ORIGINAL", "PROFESSIONAL", "CAMPAIGN", "CAMPAIGN-PRO"]) {
      await assert.rejects(
        f.q("INSERT INTO website_subdomains(subdomain,organization_id,site_id,is_alias) VALUES($1,$2,$3,true)", [address, ids.otherOrg, ids.otherSite]),
        uniqueViolation,
      );
    }
    await assert.rejects(f.q("UPDATE business_profiles SET subdomain='' WHERE organization_id=$1", [ids.org]));
    await assert.rejects(f.q("UPDATE business_websites SET subdomain='' WHERE id=$1", [ids.site]));
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [ids.otherOrg]))[0].subdomain, "competitor");
    assert.equal((await f.q("SELECT subdomain FROM business_websites WHERE id=$1", [ids.otherSite]))[0].subdomain, "other-site");
  } finally {
    await f.db.close();
  }
});

test("migration refuses inconsistent current registry ownership without changing websites", async () => {
  const f = await fixture();
  try {
    const before = await snapshot(f.q);
    for (const [organizationId, siteId, isAlias] of [
      [ids.emptyOrg, null, false],
      [ids.org, crypto.randomUUID(), false],
      [ids.org, null, true],
    ]) {
      await f.q("UPDATE website_subdomains SET organization_id=$1,site_id=$2,is_alias=$3 WHERE subdomain='original'", [organizationId, siteId, isAlias]);
      await assert.rejects(migrate(f.db), /registry requires ownership review/);
      assert.deepEqual(await snapshot(f.q), before);
      await f.q("UPDATE website_subdomains SET organization_id=$1,site_id=NULL,is_alias=false WHERE subdomain='original'", [ids.org]);
    }
    await f.q("DELETE FROM website_subdomains WHERE subdomain='original'");
    await assert.rejects(migrate(f.db), /registry requires ownership review/);
    assert.deepEqual(await snapshot(f.q), before);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains WHERE subdomain='original'"))[0].n, 0);
  } finally {
    await f.db.close();
  }
});

test("database guards reject new reserved names while existing reserved names survive", async () => {
  const f = await fixture();
  try {
    for (const address of ["api", "games", "fantasy", "www", "status"]) {
      await assert.rejects(f.q("UPDATE business_profiles SET subdomain=$1 WHERE organization_id=$2", [address, ids.org]));
      await assert.rejects(f.q("INSERT INTO business_websites(organization_id,name,subdomain,template_id,document) VALUES($1,'Reserved',$2,'law-firm','{}')", [ids.org, address]));
      assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains WHERE lower(subdomain)=$1", [address]))[0].n, 0);
    }
    await f.q("UPDATE business_profiles SET subdomain=subdomain,display_name='Still valid' WHERE organization_id=$1", [ids.reservedOrg]);
    await f.q("UPDATE business_profiles SET subdomain=subdomain WHERE organization_id=$1", [ids.legacyOrg]);
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [ids.reservedOrg]))[0].subdomain, "admin");
  } finally {
    await f.db.close();
  }
});

test("rename chains and rollback to an owned alias keep stable site identities without cycles", async () => {
  const f = await fixture();
  try {
    for (const [siteId, original, next, latest] of [
      ["primary", "original", "brand-alpha", "brand-bravo"],
      [ids.site, "campaign", "campaign-alpha", "campaign-bravo"],
    ]) {
      for (const [previousSubdomain, subdomain] of [[original, next], [next, latest], [latest, original]]) {
        const result = await f.rename({ siteId, previousSubdomain, subdomain });
        assert.equal(result.subdomain, subdomain);
        assert.equal(result.siteId, siteId);
        assert.equal(result.organizationId, ids.org);
      }
      const rows = await f.q("SELECT subdomain,organization_id,site_id,is_alias FROM website_subdomains WHERE subdomain=ANY($1::text[]) ORDER BY subdomain", [[original, next, latest]]);
      assert.equal(rows.length, 3);
      for (const row of rows) {
        assert.equal(row.organization_id, ids.org);
        assert.equal(row.site_id, siteId === "primary" ? null : siteId);
        assert.equal(row.is_alias, row.subdomain !== original);
      }
      const aliases = await f.q("SELECT subdomain,site_id FROM website_subdomain_aliases WHERE organization_id=$1 AND site_id IS NOT DISTINCT FROM $2::uuid ORDER BY subdomain", [ids.org, siteId === "primary" ? null : siteId]);
      assert.deepEqual(aliases.map((row) => row.subdomain), [next, latest].sort());
    }
  } finally {
    await f.db.close();
  }
});

test("first addresses and legacy long addresses can change without inventing an empty alias", async () => {
  const f = await fixture();
  try {
    await f.rename({ organizationId: ids.emptyOrg, previousSubdomain: "", subdomain: "first-address" });
    await f.rename({ organizationId: ids.legacyOrg, previousSubdomain: legacyAddress, subdomain: "legacy-professional" });
    assert.deepEqual(
      await f.q("SELECT subdomain,is_alias FROM website_subdomains WHERE organization_id=$1 ORDER BY subdomain", [ids.emptyOrg]),
      [{ subdomain: "first-address", is_alias: false }],
    );
    assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain=$1", [legacyAddress]))[0].is_alias, true);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains WHERE subdomain=''") )[0].n, 0);
  } finally {
    await f.db.close();
  }
});

test("renaming changes only the address and revision while preserving business and website data", async () => {
  const f = await fixture();
  try {
    const before = await snapshot(f.q);
    await f.rename({ previousSubdomain: "original", subdomain: "  New-Primary  " });
    await f.rename({ siteId: ids.site, previousSubdomain: "campaign", subdomain: "new-campaign" });
    const after = await snapshot(f.q);
    const primary = after.profiles.find((row) => row.organization_id === ids.org);
    const campaign = after.sites.find((row) => row.id === ids.site);
    assert.equal(primary.subdomain, "new-primary");
    assert.equal(primary.website_revision, 8);
    assert.equal(campaign.subdomain, "new-campaign");
    assert.equal(campaign.revision, 5);
    const expected = structuredClone(before);
    Object.assign(expected.profiles.find((row) => row.organization_id === ids.org), { subdomain: "new-primary", website_revision: 8 });
    Object.assign(expected.sites.find((row) => row.id === ids.site), { subdomain: "new-campaign", revision: 5, updated_at: campaign.updated_at });
    assert.deepEqual(after, expected);
    assert.deepEqual(
      await f.q("SELECT site_id,actor_id,actor_kind,previous_subdomain,new_subdomain FROM website_address_changes ORDER BY new_subdomain"),
      [
        { site_id: ids.site, actor_id: ids.owner, actor_kind: "owner", previous_subdomain: "campaign", new_subdomain: "new-campaign" },
        { site_id: null, actor_id: ids.owner, actor_kind: "owner", previous_subdomain: "original", new_subdomain: "new-primary" },
      ],
    );
  } finally {
    await f.db.close();
  }
});

test("owner authorization is enforced inside primary and additional website updates", async () => {
  const f = await fixture();
  try {
    const before = await snapshot(f.q);
    const claims = await reservations(f.q);
    for (const actorId of [ids.otherOwner, ids.manager, ids.inactiveOwner, ids.staff]) {
      for (const [siteId, previousSubdomain] of [["primary", "original"], [ids.site, "campaign"]]) {
        await assert.rejects(f.rename({ actorId, siteId, previousSubdomain, subdomain: "unauthorized-name" }));
      }
    }
    await assert.rejects(f.rename({ organizationId: ids.otherOrg, actorId: ids.owner, siteId: ids.otherSite, previousSubdomain: "other-site", subdomain: "foreign-site" }));
    await assert.rejects(f.rename({ organizationId: ids.org, actorId: ids.owner, siteId: ids.otherSite, previousSubdomain: "other-site", subdomain: "wrong-organization" }));
    assert.deepEqual(await snapshot(f.q), before);
    assert.deepEqual(await reservations(f.q), claims);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_address_changes"))[0].n, 0);
  } finally {
    await f.db.close();
  }
});

test("admin rename requires an active platform owner", async () => {
  const f = await fixture();
  try {
    for (const actorId of [ids.developer, ids.disabledAdmin, ids.owner]) {
      await assert.rejects(f.rename({ admin: true, actorId, previousSubdomain: "original", subdomain: "admin-denied" }));
    }
    await f.rename({ admin: true, actorId: ids.admin, previousSubdomain: "original", subdomain: "admin-renamed" });
    assert.equal((await f.q("SELECT subdomain FROM business_profiles WHERE organization_id=$1", [ids.org]))[0].subdomain, "admin-renamed");
    assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain='original'"))[0].is_alias, true);
    assert.deepEqual(
      await f.q("SELECT actor_id,actor_kind FROM website_address_changes"),
      [{ actor_id: ids.admin, actor_kind: "admin" }],
    );
  } finally {
    await f.db.close();
  }
});

test("competing primary and additional claims have one winner and preserve the losing site", async () => {
  const f = await fixture();
  try {
    // PGlite queues both SQL statements on its isolated PostgreSQL engine;
    // neither caller performs a separate availability check before claiming.
    const results = await Promise.allSettled([
      f.rename({ siteId: ids.site, previousSubdomain: "campaign", subdomain: "contested-address" }),
      f.rename({ organizationId: ids.otherOrg, actorId: ids.otherOwner, previousSubdomain: "competitor", subdomain: "contested-address" }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected").length, 1);
    const winner = (await f.q("SELECT * FROM website_subdomains WHERE subdomain='contested-address'"))[0];
    assert.equal(winner.is_alias, false);
    if (winner.site_id === ids.site) {
      assert.deepEqual((await f.q("SELECT subdomain,website_revision FROM business_profiles WHERE organization_id=$1", [ids.otherOrg]))[0], { subdomain: "competitor", website_revision: 7 });
      assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain='competitor'"))[0].is_alias, false);
    } else {
      assert.equal(winner.organization_id, ids.otherOrg);
      assert.deepEqual((await f.q("SELECT subdomain,revision FROM business_websites WHERE id=$1", [ids.site]))[0], { subdomain: "campaign", revision: 4 });
      assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain='campaign'"))[0].is_alias, false);
    }
  } finally {
    await f.db.close();
  }
});

test("stale and simultaneous renames cannot overwrite the winner or reserve losing names", async () => {
  const f = await fixture();
  try {
    const results = await Promise.allSettled([
      f.rename({ previousSubdomain: "original", subdomain: "first-choice" }),
      f.rename({ previousSubdomain: "original", subdomain: "second-choice" }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected").length, 1);
    const winner = results.find((result) => result.status === "fulfilled").value.subdomain;
    const loser = winner === "first-choice" ? "second-choice" : "first-choice";
    assert.deepEqual((await f.q("SELECT subdomain,website_revision FROM business_profiles WHERE organization_id=$1", [ids.org]))[0], { subdomain: winner, website_revision: 8 });
    await assert.rejects(f.rename({ previousSubdomain: "original", subdomain: "stale-choice" }));
    assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains WHERE subdomain=ANY($1::text[])", [[loser, "stale-choice"]]))[0].n, 0);
    assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain='original'"))[0].is_alias, true);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_address_changes"))[0].n, 1);
  } finally {
    await f.db.close();
  }
});

test("deleting a website releases its own current and historical names only", async () => {
  const f = await fixture();
  try {
    await f.rename({ siteId: ids.site, previousSubdomain: "campaign", subdomain: "campaign-pro" });
    await f.q("DELETE FROM business_websites WHERE id=$1", [ids.site]);
    assert.equal((await f.q("SELECT count(*)::int n FROM website_subdomains WHERE site_id=$1", [ids.site]))[0].n, 0);
    assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain='original'"))[0].is_alias, false);
    assert.equal((await f.q("SELECT is_alias FROM website_subdomains WHERE subdomain='other-site'"))[0].is_alias, false);
  } finally {
    await f.db.close();
  }
});
