import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as catalogue from "../src/lib/website-templates.ts";
import { load } from "./fixtures/lifecycle-db.mjs";

test("every catalogue choice produces relevant, rebranded starter copy without fictional client facts", () => {
  for (const template of catalogue.websiteTemplates) {
    const before = structuredClone(template.document);
    const document = catalogue.templateDraft(template.id, "New Client Business", { logoUrl: "https://client.example.test/logo.png", email: "public@client.example.test", phone: "+2348000000000", address: "12 Example Road", city: "Lagos", state: "Lagos State" });
    assert.deepEqual(catalogue.parseWebsiteDocument(document), document, template.id);
    assert.deepEqual(template.document, before, "Source must remain untouched: " + template.id);
    assert.equal(document.brandName, "New Client Business");
    assert.equal(document.logoUrl, "https://client.example.test/logo.png");
    assert.equal(document.contactDetails.email, "public@client.example.test");
    assert.ok(!JSON.stringify(document).includes(before.brandName), template.id + " old brand name");
    assert.deepEqual(document.reviews, []);
    assert.ok(document.offerings.every(item => item.price === undefined));
    if (document.beauty) assert.deepEqual(document.beauty.stylists, []);
    if (template.kind !== "blank") {
      assert.ok(document.intro.length > 50, template.id);
      assert.ok(document.aboutText.length > 80, template.id);
      assert.ok(document.offerings.every(item => item.description.length > 25), template.id);
      assert.doesNotMatch(document.featureText, /Good things begin with a conversation/);
      assert.ok(document.faqs.length >= 2, template.id);
    }
    for (const path of catalogue.websitePagePaths(template, document)) {
      const meta = catalogue.websitePageMeta(template, document, path);
      assert.ok(meta.title && meta.description, template.id + "/" + path);
      assert.ok(!meta.title.includes(before.brandName));
    }
  }
});

test("editing a saved customer's identity preserves their actual team, prices, reviews and stable page paths", () => {
  const template = catalogue.getWebsiteTemplate("hair-salon");
  const saved = structuredClone(template.document);
  saved.demoContent = false;
  saved.beauty.stylists = [{ name: "Actual Practitioner", role: "Stylist", bio: "Our confirmed team member.", image: saved.heroImage }];
  saved.reviews = [{ name: "Actual Client", quote: "My real feedback about " + saved.brandName + ".", rating: 5 }];
  saved.offerings[0].price = "₦45,000";
  saved.beauty.contact = { email: "old@example.test", phone: "+2348000000000", address: "12 Actual Road", whatsapp: "+2348000000000", mapUrl: "https://maps.google.com/?q=Lagos" };
  const paths = catalogue.websitePagePaths(template, saved);
  const renamed = catalogue.personalizeWebsiteDocument(saved, { brandName: "New Trading Name", phone: "+2349000000000" });
  assert.equal(renamed.beauty.contact.email, "old@example.test");
  assert.equal(renamed.beauty.contact.mapUrl, saved.beauty.contact.mapUrl);
  assert.equal(renamed.contactDetails.phone, "+2349000000000");
  assert.deepEqual(renamed.beauty.stylists, saved.beauty.stylists);
  assert.deepEqual(renamed.reviews, saved.reviews);
  assert.equal(renamed.offerings[0].price, "₦45,000");
  assert.deepEqual(catalogue.websitePagePaths(template, renamed), paths);
  assert.equal(saved.brandName, template.document.brandName);
});

test("public contact details reject invalid email, control characters and unsafe logo URLs", () => {
  const doc = catalogue.templateDraft("aurelia-med-spa", "Example Clinic");
  for (const contactDetails of [{ email: "invalid" }, { address: "<script>alert(1)</script>" }, { phone: "javascript:1234" }, { city: "City\r\nInjected" }])
    assert.throws(() => catalogue.parseWebsiteDocument({ ...doc, contactDetails }));
  assert.throws(() => catalogue.parseWebsiteDocument({ ...doc, logoUrl: "javascript:alert(1)" }));
  const clear = catalogue.personalizeWebsiteDocument({ ...doc, contactDetails: { email: "old@example.test", city: "Lagos" } }, { email: "" });
  assert.equal(clear.contactDetails.email, undefined);
  assert.equal(clear.contactDetails.city, "Lagos");
});

test("three new original med-spa sites have complete routes, original copy, valid assets and the right onboarding type", () => {
  const selection = load("src/lib/template-selection.ts", { "./website-templates": catalogue });
  const headlines = new Set();
  for (const id of ["aurelia-med-spa", "verve-aesthetics", "soma-skin-wellness"]) {
    const template = catalogue.getWebsiteTemplate(id), doc = catalogue.templateDraft(id, "Example Clinic");
    assert.equal(template.sourceId, id);
    assert.equal(selection.templateBusinessType(id), "aesthetics");
    const paths = catalogue.websitePagePaths(template, doc);
    for (const path of ["", "about", "services", "gallery", "faqs", "book", "contact"]) assert.ok(paths.includes(path), id + "/" + path);
    assert.equal(paths.length, 17);
    assert.ok(doc.offerings.every(item => item.description.length > 100));
    for (const image of [doc.heroImage, doc.beauty.aboutImage, ...doc.gallery.map(item => item.src), ...doc.offerings.map(item => item.image)]) assert.ok(existsSync(new URL("../public" + image, import.meta.url)), image);
    headlines.add(doc.headline);
  }
  assert.equal(headlines.size, 3);
});
