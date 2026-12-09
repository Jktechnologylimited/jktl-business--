import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PGlite } from "@electric-sql/pglite";
import { load } from "./fixtures/lifecycle-db.mjs";
import * as model from "../src/lib/reviews/model.ts";

const { DemoProof } = load("src/components/client-websites/demo-proof.tsx");
// Explicit test feedback; not a provider response or real customer endorsement.
const review = {
  id: "fixture-review", quote: "Test feedback <script>alert(1)</script>",
  rating: 5, display_name: "Fixture Reviewer", company: "Fixture Business", milestone: "website",
};

test("demo proof renders real JKTL work without inventing reviews, and safely escapes published feedback", () => {
  const empty = renderToStaticMarkup(React.createElement(DemoProof));
  assert.match(empty, /Some of our client work/);
  assert.doesNotMatch(empty, /What JKTL customers say|Fixture Reviewer/);
  for (const slug of ["kk-ubani-and-co", "nej", "cecilia-learning-academy"]) {
    assert.ok(empty.includes(`href="https://jktl.com.ng/case-studies/${slug}"`));
  }
  assert.equal((empty.match(/rel="noopener noreferrer"/g) || []).length, 3);
  assert.equal((empty.match(/referrerPolicy="no-referrer"/g) || []).length, 6);
  assert.equal((empty.match(/loading="lazy"/g) || []).length, 3);
  const html = renderToStaticMarkup(React.createElement(DemoProof, {
    reviews: [review, ...[2, 3, 4].map(id => ({ ...review, id: String(id) }))],
  }));
  assert.match(html, /What JKTL customers say/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.equal((html.match(/<blockquote/g) || []).length, 3);
});

test("public review reads exclude pending, rejected, withdrawn and non-consenting feedback and private columns", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE business_reviews(id text, quote text, rating int, display_name text,
      company text, milestone text, status text, public_consent boolean, moderated_at timestamptz,
      user_id text, organization_id text);`);
    for (const [id, status, consent] of [
      ["published", "PUBLISHED", true], ["pending", "PENDING", true],
      ["rejected", "REJECTED", true], ["withdrawn", "WITHDRAWN", true],
      ["private", "PUBLISHED", false],
    ]) await db.query("INSERT INTO business_reviews VALUES($1,'Fixture only',5,'Fixture','Fixture Co','website',$2,$3,now(),'private-user','private-tenant')", [id, status, consent]);
    let policy;
    const service = load("src/lib/reviews/public.ts", {
      "server-only": {}, "./model": model,
      "@/lib/db/client": { getSql: () => ({ query: async (s, p) => (await db.query(s, p)).rows }) },
      "next/cache": { unstable_cache: (fn, keys, options) => { policy = { keys, options }; return fn; } },
    });
    assert.deepEqual(policy.options, { revalidate: 60, tags: [model.PUBLIC_REVIEWS_TAG] });
    const rows = await service.publicReviews();
    assert.deepEqual(rows.map(r => r.id), ["published"]);
    assert.deepEqual(Object.keys(rows[0]).sort(), ["company", "display_name", "id", "milestone", "quote", "rating"]);
    await db.query("UPDATE business_reviews SET public_consent=false WHERE id='published'");
    assert.deepEqual(await service.publicReviews(), []);
  } finally { await db.close(); }
});

for (const [file, source, getter] of [
  ["src/app/website-preview/[token]/page.tsx", "@/lib/client-websites/service", "publicPreview"],
  ["src/app/sales-preview/[token]/page.tsx", "@/lib/sales/service", "publicDemo"],
]) test(`${getter} validates private access first and tolerates unavailable public feedback`, async () => {
  let valid = false, failure = false, reads = 0;
  const data = { name: "Fixture demo", templateId: "law-firm", document: {} };
  const { default: Page, metadata } = load(file, {
    [source]: { [getter]: async token => { assert.equal(token, "fixture-token"); return valid ? data : null; } },
    "next/navigation": { notFound: () => { throw Error("404"); } },
    "@/components/client-websites/shared-preview": { SharedWebsitePreview: props => React.createElement("div", null, props.reviews.length + " fixture reviews") },
    "@/lib/reviews/public": { publicReviews: async () => { reads++; if (failure) throw Error("Offline"); return [review]; } },
  });
  assert.deepEqual(metadata.robots, { index: false, follow: false, noarchive: true });
  const params = { params: Promise.resolve({ token: "fixture-token" }) };
  await assert.rejects(() => Page(params), /404/);
  assert.equal(reads, 0);
  valid = true;
  assert.match(renderToStaticMarkup(await Page(params)), /1 fixture reviews/);
  failure = true;
  assert.match(renderToStaticMarkup(await Page(params)), /0 fixture reviews/);
});

test("public feedback API retains its no-store response and fails without exposing diagnostics", async () => {
  const api = load("src/app/api/public/reviews/route.ts", {
    "@/lib/reviews/public": { publicReviews: async () => { throw Error("secret diagnostics"); } },
  });
  const res = await api.GET();
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { reviews: [] });
});
