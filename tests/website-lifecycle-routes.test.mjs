import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./fixtures/lifecycle-db.mjs";

const routeError = destination => { throw Error(destination); };
function page(path, problem) {
  return load(path, {
    "@/components/websites/lifecycle-settings": {},
    "@/lib/websites/lifecycle": {
      websiteLifecycleInfo: async () => { throw Error(problem); },
      recentlyDeletedWebsites: async () => { throw Error(problem); },
    },
    "next/navigation": { redirect: routeError, notFound: () => routeError("NOT_FOUND") },
  }).default;
}
test("private lifecycle pages send guests to sign-in and non-owner members back to their websites", async () => {
  for (const path of ["src/app/business/website/settings/page.tsx", "src/app/business/website/deleted/page.tsx"]) {
    const input = { searchParams: Promise.resolve({}) };
    await assert.rejects(page(path, "Not signed in.")(input), /^Error: \/login$/);
    await assert.rejects(page(path, "Only the business owner can manage website deletion and recovery.")(input), /^Error: \/business\/website$/);
    await assert.rejects(page(path, "Unexpected database outage")(input), /Unexpected database outage/);
  }
});
test("missing or invalid site identifiers use the existing private 404 rather than an error screen", async () => {
  for (const problem of ["Website not found.", "Choose a valid website."])
    await assert.rejects(page("src/app/business/website/settings/page.tsx", problem)({ searchParams: Promise.resolve({ site: "not-a-site" }) }), /NOT_FOUND/);
});
