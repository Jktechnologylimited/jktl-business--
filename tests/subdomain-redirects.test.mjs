import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { AsyncLocalStorage } from "node:async_hooks";
import { load } from "./fixtures/lifecycle-db.mjs";

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server.js");

const org = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const legacyOrg = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const longAddress = "a-published-prospect-with-a-long-existing-address";

async function database() {
  const db = new PGlite();
  const query = async (text, params = []) => (await db.query(text, params)).rows;
  await db.exec(`
    CREATE TABLE organizations(id uuid PRIMARY KEY);
    INSERT INTO organizations VALUES('${org}'),('${other}'),('${legacyOrg}');
    CREATE TABLE business_profiles(id uuid DEFAULT gen_random_uuid(),organization_id uuid UNIQUE REFERENCES organizations(id),
      display_name text,subdomain text UNIQUE,published boolean,custom_domain text DEFAULT '',custom_domain_verified boolean DEFAULT false,
      website_template_id text DEFAULT '',website_document jsonb DEFAULT '{}',website_revision int DEFAULT 0);
    INSERT INTO business_profiles(organization_id,display_name,subdomain,published,custom_domain,custom_domain_verified)
      VALUES('${org}','Primary','old-primary',true,'verified.customer.example',true),
      ('${other}','Other','other-primary',true,'',false),('${legacyOrg}','Legacy','${longAddress}',true,'',false);
    CREATE TABLE website_metric_events(organization_id uuid,created_at timestamptz);
    CREATE TABLE services(organization_id uuid,active boolean,category text,name text);
    CREATE TABLE products(organization_id uuid,active boolean,category text,name text);
    CREATE TABLE testimonials(organization_id uuid,created_at timestamptz);
  `);
  await db.exec(readFileSync("migrations/073_multiple_websites.sql", "utf8"));
  await db.exec(readFileSync("migrations/086_professional_subdomains.sql", "utf8"));
  const secondary = (await query("INSERT INTO business_websites(organization_id,name,subdomain,template_id,document,published) VALUES($1,'Secondary','old-secondary','law-firm','{}',true) RETURNING id", [org]))[0].id;
  const sql = (parts, ...params) => query(parts.reduce((text, part, index) => text + (index ? "$" + index : "") + part, ""), params);
  const pub = load("src/lib/db/public.ts", {
    "server-only": {},
    "./client": { getSql: () => sql },
    "./rows": { kobo: Number, isoDate: String },
  });
  return { db, query, pub, secondary };
}

test("aliases follow stable primary/secondary IDs through repeated renames and keep tenant domains isolated", async () => {
  const f = await database();
  try {
    for (const address of ["middle-primary", "latest-primary"])
      await f.query("UPDATE business_profiles SET subdomain=$1 WHERE organization_id=$2", [address, org]);
    for (const address of ["middle-secondary", "latest-secondary"])
      await f.query("UPDATE business_websites SET subdomain=$1 WHERE id=$2", [address, f.secondary]);
    for (const address of ["old-primary", "middle-primary", "latest-primary"]) {
      const site = await f.pub.getPublicSiteBySubdomain(address);
      assert.equal(site.profile.subdomain, "latest-primary");
      assert.equal(site.profile.customDomain, "verified.customer.example");
      assert.equal(await f.pub.getOrganizationIdBySubdomain(address), org);
    }
    for (const address of ["old-secondary", "middle-secondary", "latest-secondary"]) {
      const site = await f.pub.getPublicSiteBySubdomain(address);
      assert.equal(site.profile.subdomain, "latest-secondary");
      assert.equal(site.profile.id, f.secondary);
      assert.equal(site.profile.organizationId, org);
      assert.equal(site.profile.customDomain, "");
      assert.equal(site.profile.customDomainVerified, false);
      assert.equal(await f.pub.getOrganizationIdBySubdomain(address), org);
    }
    assert.equal((await f.pub.getPublicSiteBySubdomain(longAddress)).profile.subdomain, longAddress);
    // A corrupt cross-organization alias must never resolve another site's ID.
    await f.query("INSERT INTO website_subdomains(subdomain,organization_id,site_id,is_alias) VALUES('wrong-tenant',$1,$2,true)", [other, f.secondary]);
    assert.equal(await f.pub.getPublicSiteBySubdomain("wrong-tenant"), null);
    assert.equal(await f.pub.getOrganizationIdBySubdomain("wrong-tenant"), null);
    // Returning to an owned old address makes it current, with no alias loop.
    await f.query("UPDATE business_profiles SET subdomain='old-primary' WHERE organization_id=$1", [org]);
    assert.equal((await f.pub.getPublicSiteBySubdomain("latest-primary")).profile.subdomain, "old-primary");
  } finally { await f.db.close(); }
});

test("unpublished/deleted alias targets stay hidden and verified custom-domain lookup follows the current address", async () => {
  const f = await database();
  try {
    await f.query("UPDATE business_profiles SET subdomain='latest-primary' WHERE organization_id=$1", [org]);
    assert.equal(await f.pub.getSubdomainByCustomDomain("verified.customer.example"), "latest-primary");
    await f.query("UPDATE business_profiles SET custom_domain_verified=false,published=false WHERE organization_id=$1", [org]);
    assert.equal(await f.pub.getSubdomainByCustomDomain("verified.customer.example"), null);
    assert.equal(await f.pub.getPublicSiteBySubdomain("old-primary"), null);
    assert.equal(await f.pub.getOrganizationIdBySubdomain("old-primary"), org);
    await f.query("UPDATE business_websites SET subdomain='latest-secondary',published=false WHERE id=$1", [f.secondary]);
    assert.equal(await f.pub.getPublicSiteBySubdomain("old-secondary"), null);
    await f.query("DELETE FROM business_websites WHERE id=$1", [f.secondary]);
    assert.equal(await f.pub.getPublicSiteBySubdomain("old-secondary"), null);
    assert.equal(await f.pub.getOrganizationIdBySubdomain("old-secondary"), null);
    for (const invalid of ["//evil.example", "a.b", "a".repeat(64), "bad%0ahost"])
      assert.equal(await f.pub.getPublicSiteBySubdomain(invalid), null);
  } finally { await f.db.close(); }
});

function routing() {
  let requestHeaders = new Headers();
  let assistantCalls = 0;
  const site = { profile: { organizationId: org, subdomain: "latest-primary", displayName: "Customer", published: true,
    customDomain: "verified.customer.example", customDomainVerified: true, websiteTemplateId: "", websiteDocument: null },
    services: [], products: [], testimonials: [] };
  const notFound = () => { throw Object.assign(Error("Not found"), { status: 404 }); };
  const dependencies = {
    react: { cache: fn => fn },
    "next/headers": { headers: async () => requestHeaders },
    "next/navigation": { notFound, permanentRedirect: location => { throw Object.assign(Error("Redirect"), { status: 308, location }); } },
    "@/lib/db/public": { getPublicSiteBySubdomain: async () => site },
    "@/lib/db/prospects": { isProspectOrganization: async () => false },
    "@/lib/website-templates": load("src/lib/website-templates.ts"),
    "@/lib/public-site-assistant": { publicSiteAssistant: async () => { assistantCalls++; return null; } },
    "@/lib/prospects/site-builder": { previewNotice: () => null },
    "@/components/public-site/public-site-view": { PublicSiteView: () => null },
  };
  const helpers = load("src/lib/beauty/public-pages.ts", dependencies);
  const deps = { ...dependencies, "@/lib/beauty/public-pages": helpers };
  return { site, helpers, deps,
    headers: value => requestHeaders = new Headers(value),
    get assistantCalls() { return assistantCalls; },
    get requestHeaders() { return requestHeaders; },
  };
}

test("trusted alias destinations preserve exact browser paths/queries and cannot replace the preferred host", () => {
  const f = routing();
  const location = (host, path, search = "", rewritten = false) => f.helpers.publicSiteAliasLocation(f.site, "old-primary", new Headers({
    host, "x-jktl-public-pathname": path, "x-jktl-public-search": search,
    ...(rewritten ? { "x-jktl-public-subdomain": "old-primary" } : {}),
  }));
  const query = "?service=cut%20and%20finish&ref=a&ref=b&next=https%3A%2F%2Fevil.example";
  assert.equal(location("old-primary.jktl.com.ng", "/services/cut%20and%20finish", query, true), "https://verified.customer.example/services/cut%20and%20finish" + query);
  assert.equal(location("business.jktl.com.ng", "/sites/old-primary/menu.pdf", "?download=1"), "https://verified.customer.example/menu.pdf?download=1");
  assert.equal(location("localhost:3000", "/sites/%6Fld-primary/offer"), "https://verified.customer.example/offer");
  assert.equal(location("old-primary.localhost:3000", "/sites/old-primary/offer", "", true), "https://verified.customer.example/sites/old-primary/offer");
  assert.equal(new URL(location("old-primary.jktl.com.ng", "//evil.example/path", "", true)).host, "verified.customer.example");
  for (const host of ["unverified.customer.example", "jktl.com.ng.attacker.example", "business.jktl.com.ng@evil.example"])
    assert.equal(location(host, "/sites/old-primary/path"), null);
  f.site.profile.customDomainVerified = false;
  assert.equal(location("old-primary.jktl.com.ng", "/", "", true), "https://latest-primary.jktl.com.ng/");
  assert.equal(f.helpers.publicSiteAliasLocation(f.site, "latest-primary", new Headers({ host: "latest-primary.jktl.com.ng" })), null);
  f.site.profile.customDomainVerified = true;
  f.site.profile.customDomain = "trusted.example@evil.example";
  assert.throws(() => location("old-primary.jktl.com.ng", "/", "", true), /Invalid published host/);
});

test("root, metadata, nested pages, robots and sitemap send permanent alias redirects before rendering account content", async () => {
  const f = routing();
  const page = load("src/app/sites/[subdomain]/page.tsx", f.deps);
  const nested = load("src/app/sites/[subdomain]/[...path]/page.tsx", f.deps);
  const context = { params: Promise.resolve({ subdomain: "old-primary", path: ["menu.pdf"] }), searchParams: Promise.resolve({}) };
  f.headers({ host: "old-primary.jktl.com.ng", "x-jktl-public-subdomain": "old-primary", "x-jktl-public-pathname": "/menu.pdf", "x-jktl-public-search": "?download=1&x=1&x=2" });
  for (const render of [page.default, page.generateMetadata, nested.default, nested.generateMetadata])
    await assert.rejects(() => render(context), error => error.status === 308 && error.location === "https://verified.customer.example/menu.pdf?download=1&x=1&x=2");
  assert.equal(f.assistantCalls, 0);
  for (const resource of ["robots.txt", "sitemap.xml"]) {
    const route = load(`src/app/sites/[subdomain]/${resource}/route.ts`, f.deps);
    f.headers({ host: "business.jktl.com.ng", "x-jktl-public-pathname": `/sites/old-primary/${resource}`, "x-jktl-public-search": "?source=old" });
    const response = await route.GET(new Request(`https://business.jktl.com.ng/sites/old-primary/${resource}?source=old`, { headers: f.requestHeaders }), context);
    assert.equal(response.status, 308);
    assert.equal(response.headers.get("location"), `https://verified.customer.example/${resource}?source=old`);
    for (const header of ["cache-control", "cdn-cache-control", "vercel-cdn-cache-control"])
      assert.equal(response.headers.get(header), "no-store");
  }
  f.headers({ host: "unverified.customer.example", "x-jktl-public-pathname": "/sites/old-primary/path" });
  await assert.rejects(() => page.default(context), error => error.status === 404);
});

test("middleware forwards sanitized browser URLs without extra wildcard lookups and retains file-suffixed alias routes", async () => {
  let customLookups = 0;
  const router = load("middleware.ts", {
    "next/server": { NextResponse: {
      next: options => ({ kind: "next", options }),
      rewrite: (url, options) => ({ kind: "rewrite", url, options }),
    } },
    "@/lib/db/public": { getSubdomainByCustomDomain: async host => { customLookups++; return host === "verified.customer.example" ? "latest-primary" : null; } },
  });
  const request = (host, path = "/menu.pdf?x=1&x=2") => {
    const url = new URL("https://" + host + path); url.clone = () => new URL(url);
    return { nextUrl: url, headers: new Headers({ host, "x-jktl-public-subdomain": "spoofed", "x-jktl-public-pathname": "//evil.example", "x-jktl-public-search": "?spoofed=1" }) };
  };
  const response = await router.middleware(request("old-primary.jktl.com.ng"));
  const entry = load("src/proxy.ts", { "../middleware": router });
  assert.deepEqual(entry.config, router.config);
  assert.equal((await entry.proxy(request("old-primary.jktl.com.ng"))).url.pathname, "/sites/old-primary/menu.pdf");
  assert.equal(response.url.pathname, "/sites/old-primary/menu.pdf");
  assert.equal(response.options.request.headers.get("x-jktl-public-pathname"), "/menu.pdf");
  assert.equal(response.options.request.headers.get("x-jktl-public-search"), "?x=1&x=2");
  assert.equal(response.options.request.headers.get("x-jktl-public-subdomain"), "old-primary");
  assert.equal(response.options.headers["Cache-Control"], "no-store");
  const direct = await router.middleware(request("business.jktl.com.ng", "/sites/old-primary/menu.pdf?x=1"));
  assert.equal(direct.kind, "next");
  assert.equal(direct.options.request.headers.get("x-jktl-public-subdomain"), null);
  assert.equal(customLookups, 0);
  for (const reserved of ["www", "app", "api", "business", "admin", "accounts", "games", "fantasy"])
    assert.equal((await router.middleware(request(`${reserved}.jktl.com.ng`, "/menu.pdf"))).kind, "next");
  assert.equal(customLookups, 0);
  assert.equal((await router.middleware(request("unverified.customer.example"))).kind, "next");
  assert.equal((await router.middleware(request("verified.customer.example"))).url.pathname, "/sites/latest-primary/menu.pdf");
  for (const path of ["/menu.pdf", "/sites/old-primary/menu.pdf", "/robots.txt", "/sitemap.xml"])
    assert.equal(unstable_doesMiddlewareMatch({ config: router.config, nextConfig: {}, url: path }), true, path);
});
