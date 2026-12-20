import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as catalogue from "../src/lib/website-templates.ts";
import * as mediaModel from "../src/lib/website-media/model.ts";

const require = createRequire(import.meta.url);
const css = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
const renderers = {};
function loadRenderer(name) {
  if (renderers[name]) return renderers[name];
  const source = readFileSync(new URL(`../src/components/templates/${name}.tsx`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)(dependency => {
    if (["react", "react/jsx-runtime", "framer-motion", "lucide-react"].includes(dependency)) return require(dependency);
    if (dependency === "@/lib/website-templates") return catalogue;
    if (dependency.endsWith(".module.css")) return css;
    if (/^\.\/[A-Za-z]+$/.test(dependency)) return loadRenderer(dependency.slice(2));
    if (dependency === "@/components/whatsapp/website-whatsapp") return { WebsiteWhatsApp: () => null };
    throw new Error(`Unexpected renderer dependency: ${dependency}`);
  }, exports);
  renderers[name] = exports;
  return exports;
}
const { TemplateWebsite } = loadRenderer("TemplateWebsite");
const representativeIds = [
  "law-firm", "beauty-atelier", "family-law", "dressmaker-atelier", "jewellery-luxe", "velora-cosmetics",
  "eclat-tress", "ellie-ink", "kora-coffee", "luneform-aesthetics", "aurelia-med-spa", "verve-aesthetics", "soma-skin-wellness",
];
const imageKeys = new Set(["heroImage", "aboutImage", "logoUrl", "image", "src", "leftImage", "rightImage"]);
function mapImages(value, mapper) {
  if (Array.isArray(value)) return value.map(item => mapImages(item, mapper));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key,
    imageKeys.has(key) && typeof entry === "string" ? mapper(entry) : mapImages(entry, mapper),
  ]));
}
const render = (template, document, pagePath = "", contact) => renderToStaticMarkup(createElement(TemplateWebsite, {
  template, document, pagePath, preview: true, contact,
}));
const imageTags = html => html.match(/<img\b[^>]*>/g) || [];
const heroCount = (html, url) => imageTags(html).filter(tag => tag.includes(`src="${url}"`)).length;

test("image metadata survives document JSON round trips and preserves decorative alt text", () => {
  const doc = catalogue.templateDraft("beauty-atelier");
  doc.imageMetadata = {
    [doc.heroImage]: { alt: "  Owner's studio portrait & details  ", ignored: "discard" },
    [doc.beauty.aboutImage]: { alt: "" },
  };
  const parsed = catalogue.parseWebsiteDocument(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(parsed.imageMetadata, {
    [doc.heroImage]: { alt: "Owner's studio portrait & details" },
    [doc.beauty.aboutImage]: { alt: "" },
  });
  assert.deepEqual(catalogue.parseWebsiteDocument(JSON.parse(JSON.stringify(parsed))), parsed);
  assert.equal(catalogue.websiteImageAlt(parsed, doc.heroImage, "Legacy description"), "Owner's studio portrait & details");
  assert.equal(catalogue.websiteImageAlt(parsed, doc.beauty.aboutImage, "Legacy description"), "");
  assert.equal(catalogue.websiteImageAlt(parsed, "https://example.test/legacy.jpg", "Legacy description"), "Legacy description");
  assert.equal(catalogue.templateDraft("beauty-atelier").imageMetadata, undefined);
});

test("image metadata rejects malformed descriptions and unsafe or excessive URL keys", () => {
  const base = catalogue.templateDraft("school");
  const validUrl = "https://example.test/owner-image.jpg";
  for (const alt of [null, 12, {}, "a".repeat(201), "a\nline", "a\u0000line", "<image>", "bad>description"]) {
    assert.throws(() => catalogue.parseWebsiteDocument({ ...base, imageMetadata: { [validUrl]: { alt } } }), /image descriptions/);
  }
  for (const url of ["", "javascript:alert(1)", "data:image/png;base64,AA", "http://example.test/image.jpg", "https://user:password@example.test/image.jpg", "/template-photos/beauty/../../private.jpg", "a".repeat(2001)]) {
    assert.throws(() => catalogue.parseWebsiteDocument({ ...base, imageMetadata: { [url]: { alt: "Description" } } }));
  }
  for (const imageMetadata of [null, [], "description", { [validUrl]: null }, { [validUrl]: [] }, { [validUrl]: {} }, Object.fromEntries(Array.from({ length: 101 }, (_, index) => [`https://example.test/${index}.jpg`, { alt: "Description" }]))]) {
    assert.throws(() => catalogue.parseWebsiteDocument({ ...base, imageMetadata }), /image descriptions/);
  }
});

test("every renderer uses saved image descriptions in actual page markup", () => {
  for (const id of representativeIds) {
    const template = catalogue.getWebsiteTemplate(id);
    const doc = catalogue.templateDraft(id);
    doc.logoUrl = "https://example.test/owner-logo.png";
    const urls = new Set();
    mapImages(doc, url => { if (url) urls.add(url); return url; });
    doc.imageMetadata = Object.fromEntries([...urls].map(url => [url, { alt: "Owner supplied image description" }]));
    const saved = catalogue.parseWebsiteDocument(JSON.parse(JSON.stringify(doc)));
    let count = 0;
    for (const path of catalogue.websitePagePaths(template, saved)) {
      const tags = imageTags(render(template, saved, path));
      count += tags.length;
      for (const tag of tags) assert.match(tag, /alt="Owner supplied image description"/, `${id}/${path}: ${tag}`);
    }
    assert.ok(count > 0, id);
  }
  const template = catalogue.getWebsiteTemplate("law-firm");
  const doc = catalogue.templateDraft(template.id);
  doc.imageMetadata = { [doc.heroImage]: { alt: 'Owner\'s image & "details"' } };
  assert.match(render(template, catalogue.parseWebsiteDocument(doc)), /alt="Owner&#x27;s image &amp; &quot;details&quot;"/);
  doc.imageMetadata[doc.heroImage].alt = "";
  assert.ok(imageTags(render(template, doc)).some(tag => tag.includes(`src="${doc.heroImage}"`) && tag.includes('alt=""')));
});

test("removing image fields survives saving and emits no empty images or background URLs", () => {
  for (const id of representativeIds) {
    const template = catalogue.getWebsiteTemplate(id);
    const removed = mapImages(catalogue.templateDraft(id), () => "");
    removed.logoUrl = "";
    const saved = catalogue.parseWebsiteDocument(JSON.parse(JSON.stringify(removed)));
    assert.equal(saved.heroImage, "");
    assert.ok(saved.gallery.every(item => item.src === ""));
    for (const path of catalogue.websitePagePaths(template, saved)) {
      const html = render(template, saved, path, { logoUrl: "https://example.test/profile-logo.png" });
      assert.equal(imageTags(html).length, 0, `${id}/${path}`);
      assert.doesNotMatch(html, /url\((?:&quot;|"|'|\s)*\)/, `${id}/${path}`);
      assert.match(html, /<h1[\s>]/, `${id}/${path}`);
    }
  }
});

test("an explicitly removed offering image stays absent while legacy missing images retain their fallback", () => {
  for (const id of ["beauty-atelier", "dressmaker-atelier", "jewellery-luxe", "velora-cosmetics", "eclat-tress", "ellie-ink", "kora-coffee", "luneform-aesthetics", "aurelia-med-spa", "verve-aesthetics", "soma-skin-wellness"]) {
    const template = catalogue.getWebsiteTemplate(id);
    const doc = catalogue.templateDraft(id);
    doc.heroImage = "https://example.test/unique-hero.jpg";
    doc.offerings.forEach(item => { item.image = ""; });
    const removed = catalogue.parseWebsiteDocument(doc);
    const legacy = structuredClone(removed);
    legacy.offerings.forEach(item => { delete item.image; });
    let removedCount = 0, legacyCount = 0;
    for (const path of catalogue.websitePagePaths(template, removed)) {
      removedCount += heroCount(render(template, removed, path), doc.heroImage);
      legacyCount += heroCount(render(template, legacy, path), doc.heroImage);
    }
    assert.ok(legacyCount > removedCount, `${id}: missing image must retain a fallback; explicit removal must not`);
  }
});

test("removed about and journey photographs do not borrow a nonempty hero image", () => {
  for (const id of ["family-law", "jewellery-luxe", "velora-cosmetics", "kora-coffee"]) {
    const template = catalogue.getWebsiteTemplate(id);
    const doc = catalogue.templateDraft(id);
    doc.heroImage = "https://example.test/unique-hero.jpg";
    doc.aboutImage = "";
    const removed = catalogue.parseWebsiteDocument(doc);
    const legacy = structuredClone(removed);
    delete legacy.aboutImage;
    let removedCount = 0, legacyCount = 0;
    for (const path of catalogue.websitePagePaths(template, removed)) {
      removedCount += heroCount(render(template, removed, path), doc.heroImage);
      legacyCount += heroCount(render(template, legacy, path), doc.heroImage);
    }
    assert.ok(legacyCount > removedCount, id);
  }
  for (const id of ["luneform-aesthetics", "aurelia-med-spa", "soma-skin-wellness"]) {
    const template = catalogue.getWebsiteTemplate(id);
    const doc = mapImages(catalogue.templateDraft(id), () => "");
    doc.heroImage = "https://example.test/unique-hero.jpg";
    assert.equal(imageTags(render(template, catalogue.parseWebsiteDocument(doc))).length, 1, id);
  }
});

test("a missing document logo inherits the profile logo and an explicit removal suppresses it", () => {
  const template = catalogue.getWebsiteTemplate("law-firm");
  const doc = catalogue.templateDraft(template.id);
  const contact = { logoUrl: "https://example.test/profile-logo.png" };
  delete doc.logoUrl;
  assert.match(render(template, doc, "", contact), /src="https:\/\/example.test\/profile-logo.png"/);
  doc.logoUrl = "";
  assert.doesNotMatch(render(template, catalogue.parseWebsiteDocument(doc), "", contact), /src="https:\/\/example.test\/profile-logo.png"/);
});

test("the coffee craft photo follows its edited gallery slot through replacement and removal", () => {
  const template = catalogue.getWebsiteTemplate("kora-coffee");
  const doc = catalogue.templateDraft(template.id);
  const index = template.document.gallery.findIndex(item => item.src.includes("roasting"));
  assert.ok(index >= 0);
  const craftImages = document => imageTags(render(template, document).match(/<div class="processImage">([\s\S]*?)<\/div>/)?.[1] || "");
  doc.gallery[index].src = "https://example.test/our-coffee-craft.jpg";
  doc.imageMetadata = { [doc.gallery[index].src]: { alt: "Our coffee craft" } };
  const replaced = craftImages(catalogue.parseWebsiteDocument(doc));
  assert.equal(replaced.length, 1);
  assert.match(replaced[0], /src="https:\/\/example.test\/our-coffee-craft.jpg" alt="Our coffee craft"/);
  doc.gallery[index].src = "";
  assert.equal(craftImages(catalogue.parseWebsiteDocument(doc)).length, 0);
});

test("managed image addresses remain editable outside the customer upload provider", () => {
  let actionCalls = 0;
  const blockedAction = () => { actionCalls++; throw new Error("Image actions must not run during server rendering."); };
  const dependencies = {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "lucide-react": require("lucide-react"),
    "@/lib/actions/website-media-actions": { listWebsiteImagesAction: blockedAction, uploadWebsiteImageAction: blockedAction },
    "@/lib/website-media/model": mediaModel,
  };
  const source = readFileSync(new URL("../src/components/website/image-upload-field.tsx", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)(dependency => {
    if (dependency in dependencies) return dependencies[dependency];
    throw new Error(`Unexpected image field dependency: ${dependency}`);
  }, exports);
  const { ImageUploadField, WebsiteImageProvider } = exports;
  const field = () => createElement(ImageUploadField, {
    label: "Hero photograph", value: "https://example.test/managed-hero.jpg", alt: "Managed hero",
    onChange: () => assert.fail("Server rendering must not change the managed image."),
  });
  const inputTags = html => html.match(/<input\b[^>]*>/g) || [];
  const fileInput = html => inputTags(html).find(tag => tag.includes('type="file"'));
  const managed = renderToStaticMarkup(field());
  assert.match(managed, /Managed image address/);
  const addressInput = inputTags(managed).find(tag => tag.includes('type="url"'));
  assert.ok(addressInput);
  assert.match(addressInput, /value="https:\/\/example.test\/managed-hero.jpg"/);
  assert.doesNotMatch(addressInput, /\b(?:disabled|readonly)\b/i);
  assert.ok(fileInput(managed));
  assert.match(fileInput(managed), /\bdisabled=""/);
  for (const mode of ["live", "unsupported"]) {
    const html = renderToStaticMarkup(createElement(WebsiteImageProvider, { mode }, field()));
    assert.doesNotMatch(html, /Managed image address|type="url"/, mode);
    assert.ok(fileInput(html), mode);
    if (mode === "live") {
      assert.doesNotMatch(fileInput(html), /\bdisabled\b/, mode);
      assert.match(html, /Choose uploaded image/);
    } else {
      assert.match(fileInput(html), /\bdisabled=""/, mode);
      assert.doesNotMatch(html, /Choose uploaded image/);
    }
  }
  assert.equal(actionCalls, 0);
});
