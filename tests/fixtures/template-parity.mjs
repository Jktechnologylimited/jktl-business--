import assert from "node:assert/strict";

/** Business may add account settings without changing Main's advertised templates or their public page content. */
export async function assertPublicTemplateParity(business) {
  const main = await import("../../../jktl-main/lib/website-templates.ts");
  assert.deepEqual(business.websiteTemplates, main.websiteTemplates);
  for (const template of business.websiteTemplates) {
    const counterpart = main.getWebsiteTemplate(template.id);
    assert.deepEqual(business.websitePagePaths(template), main.websitePagePaths(counterpart), template.id);
    for (const page of business.websitePagePaths(template)) assert.deepEqual(business.websitePageMeta(template,template.document,page),main.websitePageMeta(counterpart,counterpart.document,page),template.id+"/"+page);
  }
}
