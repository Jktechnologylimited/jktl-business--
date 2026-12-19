import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as catalog from "../src/lib/website-templates.ts";

const require = createRequire(import.meta.url);
let enabled = true;
function load(file, dependencies = {}) {
  const out = {};
  new Function("require", "exports", ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX, esModuleInterop:true}}).outputText)((name) => {
    if (name in dependencies) return dependencies[name];
    if (["react", "react/jsx-runtime", "react-dom", "lucide-react"].includes(name)) return require(name);
    if (name === "@/components/features/product-capabilities") return {useProductCapabilities:()=>({whatsappClickToChat:enabled})};
    if (name === "@/lib/website-templates") return catalog;
    if (name.endsWith(".module.css")) return {__esModule:true,default:new Proxy({}, {get:(_,key)=>String(key)})};
    throw Error("Unexpected dependency " + name);
  }, out);
  return out;
}
const contact = load("../src/components/whatsapp/website-whatsapp.tsx");
const configured = (id="law-firm", number="+234 803 123 4567") => ({...catalog.templateDraft(id,"Aster Business"),whatsapp:{enabled:true,number,placement:"left",message:"",contactButton:true,contextualEnquiries:true,availabilityNote:"Our team replies during business hours."}});

test("WhatsApp numbers normalize Nigerian national and explicit international formats and reject URLs or ambiguous inputs", () => {
  for (const value of ["08031234567", "8031234567", "+234 803 123 4567", "2348031234567", "002348031234567"]) assert.equal(catalog.normalizeWebsiteWhatsAppNumber(value), "2348031234567", value);
  assert.equal(catalog.normalizeWebsiteWhatsAppNumber("+44 7700 900123"), "447700900123");
  assert.equal(catalog.normalizeWebsiteWhatsAppNumber("0014155552671"), "14155552671");
  for (const value of ["447700900123", "http://wa.me/2348031234567", "+234<script>", "23+48031234567", "++2348031234567", "00000000000", "123", "+00000000000", "+1234567890123456"]) assert.equal(catalog.normalizeWebsiteWhatsAppNumber(value), null, value);
});

test("document validation preserves editable WhatsApp settings and rejects invalid server input", () => {
  const doc = configured();
  assert.deepEqual(catalog.parseWebsiteDocument(doc).whatsapp, doc.whatsapp);
  for (const patch of [{number:"123"},{number:""},{placement:"outside"},{enabled:"true"},{message:"bad\nheader"},{message:"x".repeat(501)},{availabilityNote:"<script>"},{contactButton:1},{contextualEnquiries:null}]) assert.throws(()=>catalog.parseWebsiteDocument({...doc,whatsapp:{...doc.whatsapp,...patch}}), /WhatsApp/);
  assert.equal(catalog.parseWebsiteDocument({...doc,whatsapp:{...doc.whatsapp,enabled:false,number:""}}).whatsapp.enabled,false);
});

test("click-to-chat uses only each configured merchant number and safely encodes actual business/service/product/appointment messages", () => {
  const a = configured(), b = configured("law-firm","+44 7700 900123");
  assert.match(catalog.websiteWhatsAppHref(a),/^https:\/\/wa.me\/2348031234567\?text=/);
  assert.match(catalog.websiteWhatsAppHref(b),/^https:\/\/wa.me\/447700900123\?text=/);
  const own = { ...a, whatsapp:{...a.whatsapp,message:"Hello & thanks? A/B"} };
  assert.equal(new URL(catalog.websiteWhatsAppHref(own)).searchParams.get("text"),"Hello & thanks? A/B");
  for (const kind of ["service","product","appointment"]) {
    const text = new URL(catalog.websiteWhatsAppHref(a,{kind,title:"Facial & skin review"})).searchParams.get("text");
    assert.ok(text.includes("Aster Business")); assert.ok(text.includes("Facial & skin review"));
    assert.doesNotMatch(text,/confirmed|₦/i);
  }
  assert.equal(catalog.websiteWhatsAppHref({...a,whatsapp:{...a.whatsapp,enabled:false}}),null);
  const noWhatsApp = catalog.templateDraft("law-firm","Private Business");
  noWhatsApp.contactDetails={phone:"+2348031234567"};
  assert.equal(catalog.websiteWhatsAppHref(noWhatsApp),null,"general contact phone is not an authorized WhatsApp configuration");
});

test("legacy explicitly configured salon WhatsApp remains compatible while new settings can disable it", () => {
  const doc=catalog.templateDraft("hair-salon","Legacy Salon");
  doc.beauty.contact.whatsapp="08031234567";
  assert.match(catalog.websiteWhatsAppHref(doc),/wa.me\/2348031234567/);
  doc.whatsapp={...catalog.websiteWhatsAppSettings(doc),enabled:false};
  assert.equal(catalog.websiteWhatsAppHref(doc),null);
});

test("one shared control renders for every supported design with accessible safe external links and can be disabled globally", () => {
  for (const template of catalog.websiteTemplates) {
    const doc={...template.document,whatsapp:configured().whatsapp};
    const html=renderToStaticMarkup(createElement(contact.WebsiteWhatsApp,{document:doc,pagePath:"contact"}));
    assert.equal((html.match(/href="https:\/\/wa.me\/2348031234567/g)||[]).length,2,template.id);
    assert.match(html,/aria-label="Chat with/);
    assert.match(html,/rel="noopener noreferrer"/);
    assert.match(html,/target="_blank"/);
    assert.doesNotMatch(html,/script|iframe|api\//);
  }
  enabled=false;
  try { assert.equal(renderToStaticMarkup(createElement(contact.WebsiteWhatsApp,{document:configured()})),""); }
  finally {enabled=true;}
});

test("shared control uses real current service context and respects optional contact and placement settings", () => {
  const doc=configured("hair-salon");
  const service=doc.offerings[0];
  const html=renderToStaticMarkup(createElement(contact.WebsiteWhatsApp,{document:doc,pagePath:"services/"+catalog.beautyServiceSlug(service,0)}));
  const href=html.match(/href="([^"]+)"/)[1].replace(/&amp;/g,"&").replace(/&#x27;/g,"'");
  assert.ok(new URL(href).searchParams.get("text").includes(service.title));
  const hidden={...doc,whatsapp:{...doc.whatsapp,contactButton:false,placement:"right"}};
  const onlyFloating=renderToStaticMarkup(createElement(contact.WebsiteWhatsApp,{document:hidden,pagePath:"contact"}));
  assert.equal((onlyFloating.match(/href=/g)||[]).length,1);
  assert.match(onlyFloating,/floating right/);
  const css=readFileSync(new URL("../src/components/whatsapp/website-whatsapp.module.css",import.meta.url),"utf8");
  assert.match(css,/safe-area-inset-bottom/); assert.match(css,/focus-visible/); assert.match(css,/min-height:48px/);
});
