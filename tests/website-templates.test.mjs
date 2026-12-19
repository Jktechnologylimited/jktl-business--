import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { PGlite } from "@electric-sql/pglite";
import * as catalogue from "../src/lib/website-templates.ts";
import whatsappRenderer from "./fixtures/whatsapp-renderer.mjs";
import { assertPublicTemplateParity } from "./fixtures/template-parity.mjs";
const require = createRequire(import.meta.url);
function loadTs(path, dependencies) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name in dependencies) return dependencies[name];
    if (name === "@/components/whatsapp/website-whatsapp") return whatsappRenderer;
    if (name === "lucide-react") return require("lucide-react");
    throw new Error(`Unexpected dependency ${name}`);
  }, exports);
  return exports;
}
const storage = loadTs("../src/lib/website-template-store.ts", { "./website-templates": catalogue });
const { BeautyWebsite, BeautyRequestForm } = loadTs(
  "../src/components/templates/BeautyWebsite.tsx",
  {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/lib/website-templates": catalogue,
    "./BeautyWebsite.module.css": {
      default: new Proxy({}, { get: (_, key) => String(key) }),
    },
  },
);
const { LegalWebsite } = loadTs(
  "../src/components/templates/LegalWebsite.tsx",
  {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/lib/website-templates": catalogue,
    "./LegalWebsite.module.css": {
      __esModule: true,
      default: new Proxy({}, { get: (_, key) => String(key) }),
    },
  },
);
const { DressmakerWebsite } = loadTs(
  "../src/components/templates/DressmakerWebsite.tsx",
  {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "framer-motion": require("framer-motion"),
    "lucide-react": require("lucide-react"),
    "@/lib/website-templates": catalogue,
    "./DressmakerWebsite.module.css": {
      __esModule: true,
      default: new Proxy({}, { get: (_, key) => String(key) }),
    },
  },
);
const { JewelleryWebsite } = loadTs(
  "../src/components/templates/JewelleryWebsite.tsx",
  {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "framer-motion": require("framer-motion"),
    "lucide-react": require("lucide-react"),
    "@/lib/website-templates": catalogue,
    "./JewelleryWebsite.module.css": {
      __esModule: true,
      default: new Proxy({}, { get: (_, key) => String(key) }),
    },
  },
);
const { OccasionWebsite } = loadTs(
  "../src/components/templates/OccasionWebsite.tsx",
  {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "framer-motion": require("framer-motion"),
    "lucide-react": require("lucide-react"),
    "@/lib/website-templates": catalogue,
    "./BeautyWebsite": { BeautyRequestForm },
    "./OccasionWebsite.module.css": {
      __esModule: true,
      default: new Proxy({}, { get: (_, k) => String(k) }),
    },
  },
);
const { TattooWebsite } = loadTs(
  "../src/components/templates/TattooWebsite.tsx",
  {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "framer-motion": require("framer-motion"),
    "lucide-react": require("lucide-react"),
    "@/lib/website-templates": catalogue,
    "./BeautyWebsite": { BeautyRequestForm },
    "./TattooWebsite.module.css": {
      __esModule: true,
      default: new Proxy({}, { get: (_, k) => String(k) }),
    },
  },
);
const { CosmeticsWebsite } = loadTs(
  "../src/components/templates/CosmeticsWebsite.tsx",
  {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "framer-motion": require("framer-motion"),
    "lucide-react": require("lucide-react"),
    "@/lib/website-templates": catalogue,
    "./BeautyWebsite": { BeautyRequestForm },
    "./CosmeticsWebsite.module.css": {
      __esModule: true,
      default: new Proxy({}, { get: (_, k) => String(k) }),
    },
  },
);
const sharedRendererDeps = {
  react: require("react"),
  "react/jsx-runtime": require("react/jsx-runtime"),
  "framer-motion": require("framer-motion"),
  "lucide-react": require("lucide-react"),
  "@/lib/website-templates": catalogue,
  "./BeautyWebsite": { BeautyRequestForm },
};
const rendererCss = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
const { CoffeeWebsite } = loadTs("../src/components/templates/CoffeeWebsite.tsx", { ...sharedRendererDeps, "./CoffeeWebsite.module.css": rendererCss });
const medicalStarters = loadTs("../src/components/templates/MedicalStarterHome.tsx", { ...sharedRendererDeps, "./MedicalWebsite.module.css": rendererCss });
const { MedicalWebsite } = loadTs("../src/components/templates/MedicalWebsite.tsx", { ...sharedRendererDeps, "./MedicalStarterHome": medicalStarters, "./MedicalWebsite.module.css": rendererCss });
test("all industry templates plus the new beauty atelier and blanks have complete, valid, independent documents", () => {
  const { websiteTemplates: all } = catalogue;
  assert.equal(all.length, 227);
  assert.equal(all.filter((t) => t.kind !== "blank").length, 225);
  assert.equal(new Set(all.map((t) => t.id)).size, 227);
  assert.ok(new Set(all.map((t) => t.layout)).size >= 10);
  for (const id of ["law-firm", "church", "school", "music-label", "med-spa"])
    assert.ok(catalogue.getWebsiteTemplate(id));
  for (const template of all) {
    assert.deepEqual(
      catalogue.parseWebsiteDocument(template.document),
      template.document,
    );
    assert.equal(
      new Set(template.sectionOrder).size,
      template.sectionOrder.length,
    );
    assert.ok(
      template.sectionOrder.every((key) =>
        [
          "about",
          "feature",
          "gallery",
          "offerings",
          "faq",
          "areas",
          "reviews",
        ].includes(key),
      ),
    );
    assert.equal(
      catalogue.templateEditorPath(template.id),
      catalogue.isSelectableWebsiteTemplate(template)
        ? `/business/website/template?template=${template.id}`
        : "/business/templates",
    );
    assert.equal(
      catalogue.templateLoginPath(template.id),
      catalogue.isSelectableWebsiteTemplate(template)
        ? `/login?template=${template.id}`
        : "/login",
    );
    assert.ok(
      existsSync(
        new URL(
          `../public/template-art/${template.sourceId || template.id}.svg`,
          import.meta.url,
        ),
      ) || (template.document.heroImage.startsWith("/template-photos/") && existsSync(new URL("../public" + template.document.heroImage, import.meta.url))),
    );
    const draft = catalogue.templateDraft(template.id, "My own business");
    assert.equal(draft.brandName, "My own business");
    if (draft.offerings.length) {
      draft.offerings[0].title = "changed";
      assert.notEqual(template.document.offerings[0].title, "changed");
    }
  }
  assert.equal(
    catalogue.templateEditorPath("https://evil.example"),
    "/business/templates",
  );
  assert.equal(catalogue.templateLoginPath("unknown"), "/login");
});
test("documents reject dangerous image protocols, invalid colours, oversized content and unexpected structure", () => {
  const base = catalogue.templateDraft("school");
  for (const patch of [
    { heroImage: "javascript:alert(1)" },
    { heroImage: "data:text/html,hello" },
    { heroImage: "https://user:password@example.com/image.jpg" },
    { accent: "red" },
    { headline: "" },
    { aboutText: "a".repeat(5001) },
    { offerings: [] },
    { gallery: [] },
    { faqs: [{ question: "why", answer: 12 }] },
    { featureItems: [""] },
    { version: 2 },
  ])
    assert.throws(() => catalogue.parseWebsiteDocument({ ...base, ...patch }));
  const cleaned = catalogue.parseWebsiteDocument({
    ...base,
    organizationId: "forged",
    published: true,
  });
  assert.equal("organizationId" in cleaned, false);
  assert.equal("published" in cleaned, false);
});
test("actual full-site renderer renders every template and safely escapes edited copy", () => {
  const { TemplateWebsite } = loadTs(
    "../src/components/templates/TemplateWebsite.tsx",
    {
      "@/lib/website-templates": catalogue,
      react: require("react"),
      "react/jsx-runtime": require("react/jsx-runtime"),
      "./BeautyWebsite": { BeautyWebsite },
      "./LegalWebsite": { LegalWebsite },
      "./DressmakerWebsite": { DressmakerWebsite },
      "./JewelleryWebsite": { JewelleryWebsite },
      "./OccasionWebsite": { OccasionWebsite },
      "./TattooWebsite": { TattooWebsite },
      "./CosmeticsWebsite": { CosmeticsWebsite },
      "./CoffeeWebsite": { CoffeeWebsite },
      "./MedicalWebsite": { MedicalWebsite },
      "./TemplateWebsite.module.css": {
        __esModule: true,
        default: new Proxy({}, { get: (_, key) => String(key) }),
      },
    },
  );
  for (const template of catalogue.websiteTemplates) {
    const html = renderToStaticMarkup(
      createElement(TemplateWebsite, {
        template,
        document: template.document,
        preview: true,
      }),
    );
    assert.equal(
      (html.match(/aria-label="Sign in to JKTL Business"/g) || []).length,
      1,
      template.id,
    );
    assert.ok(
      html.includes(
        (template.document.design === "medical" ? "" : "https://business.jktl.com.ng") + catalogue.templateLoginPath(template.id),
      ),
      template.id,
    );
    if (template.document.design === "coffee") {
      assert.equal(catalogue.templatePageKind(template), "landing");
      assert.match(html, /data-page-kind="landing"/);
      assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
      for (const section of ["home", "offerings", "about", "approach", "gallery", "questions", "contact"]) assert.ok(html.includes('id="' + section + '"'));
      continue;
    }
    if (template.document.design === "legal") {
      assert.ok(html.includes('id="legal-content"'));
      assert.ok(html.includes('href="/practice-areas"'));
      continue;
    }
    if (template.document.design === "medical") {
      assert.ok(html.includes('id="medical-content"'));
      assert.ok(html.includes('href="/services"'));
      continue;
    }
    if (template.document.beauty) {
      assert.ok(
        html.includes(
          ["bridal", "nail", "extensions", "tress"].includes(
            template.document.beauty.design,
          )
            ? 'id="occasion-content"'
            : template.document.beauty.design === "tattoo"
              ? 'id="tattoo-content"'
              : 'id="salon-content"',
        ),
      );
      assert.ok(html.includes('href="/about"'));
      assert.ok(html.includes('href="/services"'));
      continue;
    }
    if (catalogue.templatePageKind(template) === "website") {
      const paths = catalogue.websitePagePaths(template);
      assert.ok(paths.length > 1, template.id);
      assert.equal((html.match(/<h1/g) || []).length, 1, template.id);
      for (const path of paths) {
        const pageHtml = renderToStaticMarkup(
          createElement(TemplateWebsite, {
            template,
            document: template.document,
            pagePath: path,
            preview: true,
          }),
        );
        assert.equal(
          (pageHtml.match(/<h1/g) || []).length,
          1,
          template.id + "/" + path,
        );
        assert.ok(pageHtml.length > 1200);
        const heading = catalogue.websitePageMeta(
          template,
          template.document,
          path,
        ).heading;
        if (heading)
          assert.ok(
            heading.split("\n").every(part => pageHtml.includes(part.replaceAll("&", "&amp;").replaceAll("'", "&#x27;"))),
            template.id + "/" + path + " heading",
          );
      }
      continue;
    }
    const sections = template.document.blank ? [] : template.sectionOrder;
    for (const id of [
      "home",
      "contact",
      ...sections.map(
        (key) =>
          ({ feature: "approach", faq: "questions", areas: "service-areas" })[
            key
          ] || key,
      ),
    ])
      assert.ok(html.includes(`id="${id}"`), `${template.id} missing ${id}`);
    assert.ok(html.includes(`data-layout="${template.layout}"`));
    assert.ok(
      html.includes(template.document.headline.replaceAll("&", "&amp;")),
    );
    assert.ok(!html.includes("undefined"));
  }
  const template = catalogue.getWebsiteTemplate("law-firm");
  const doc = { ...template.document, headline: "<script>alert(1)</script>" };
  const html = renderToStaticMarkup(
    createElement(TemplateWebsite, {
      template,
      document: doc,
      contact: { email: "owner@example.com", phone: "+2347000000000" },
    }),
  );
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("&lt;script&gt;"));
  const contactHtml = renderToStaticMarkup(
    createElement(TemplateWebsite, {
      template,
      document: doc,
      pagePath: "contact",
      contact: { email: "owner@example.com", phone: "+2347000000000" },
    }),
  );
  assert.ok(contactHtml.includes("mailto:owner@example.com"));
  assert.ok(contactHtml.includes("tel:+2347000000000"));
});
test("Main and Business publish the same catalogue, page content and visual assets", async (t) => {
  const root = new URL("../../jktl-main/", import.meta.url);
  if (!existsSync(root))
    return t.skip("Optional paired-checkout consistency check.");
  await assertPublicTemplateParity(catalogue);
  // The Business wrapper additionally supplies server-approved WhatsApp controls.
  for (const [a, b] of [
    [
      "../src/components/templates/OccasionWebsite.module.css",
      "components/templates/OccasionWebsite.module.css",
    ],
    [
      "../src/components/templates/JewelleryWebsite.tsx",
      "components/templates/JewelleryWebsite.tsx",
    ],
    [
      "../src/components/templates/JewelleryWebsite.module.css",
      "components/templates/JewelleryWebsite.module.css",
    ],
    [
      "../src/components/templates/DressmakerWebsite.tsx",
      "components/templates/DressmakerWebsite.tsx",
    ],
    [
      "../src/components/templates/DressmakerWebsite.module.css",
      "components/templates/DressmakerWebsite.module.css",
    ],
    [
      "../src/components/templates/TemplateWebsite.module.css",
      "components/templates/TemplateWebsite.module.css",
    ],
  ])
    assert.equal(
      createHash("sha256")
        // Business already renamed this local binding to avoid Next's injected
        // process.env macro. The renderers otherwise remain byte-for-byte equal.
        .update(readFileSync(new URL(a, import.meta.url), "utf8").replace(/\bprocessSection\b/g, "process"))
        .digest("hex"),
      createHash("sha256")
        .update(readFileSync(new URL(b, root), "utf8").replace(/\bprocessSection\b/g, "process"))
        .digest("hex"),
      a,
    );
});
test("database and real save action: tenant isolation, roles, draft/publish, concurrency, and migration repeatability", async (t) => {
  const db = new PGlite();
  try {
    for (const file of readdirSync(new URL("../migrations/", import.meta.url))
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await db.exec(
        readFileSync(
          new URL(`../migrations/${file}`, import.meta.url),
          "utf8",
        ).replace(/CREATE EXTENSION[^;]*;/gi, ""),
      );
    const query = async (text, params) => (await db.query(text, params)).rows;
    const [{ id: orgA }, { id: orgB }] = await query(
      "INSERT INTO organizations(name,slug) VALUES ('Template A','template-a'),('Template B','template-b') RETURNING id",
      [],
    );
    const [{ id: userId }] = await query(
      "INSERT INTO users(name,email,password_hash) VALUES ('Template user','template@example.com','fixture') RETURNING id",
      [],
    );
    await query(
      "INSERT INTO business_profiles(organization_id,business_type,display_name,subdomain) VALUES ($1,'general','Original A','template-a'),($2,'general','Original B','template-b')",
      [orgA, orgB],
    );
    await query(
      "INSERT INTO organization_members(organization_id,user_id,name,email,role) VALUES ($1,$2,'Template user','template@example.com','staff')",
      [orgA, userId],
    );
    let signedIn = true;
    const invalidated = [];
    const sql = async (parts, ...values) =>
      query(
        parts.reduce((text, part, i) => text + (i ? `$${i}` : "") + part, ""),
        values,
      );
    sql.query = query;
    const actions = loadTs("../src/lib/actions/website-template-actions.ts", {
      "next/cache": { revalidatePath: (path) => invalidated.push(path) },
      "@/lib/session": {
        requireSession: async () => {
          if (!signedIn) throw new Error("Not signed in.");
          return { organizationId: orgA, userId };
        },
      },
      "@/lib/db/client": {
        getSql: () => sql,
        isSchemaOutOfDateError: (e) => ["42P01", "42703"].includes(e?.code),
      },
      "@/lib/db/organizations": {
        getBusinessProfile: async (id) => {
          const [r] = await query(
            "SELECT * FROM business_profiles WHERE organization_id=$1",
            [id],
          );
          return {
            id: r.id,
            organizationId: r.organization_id,
            subdomain: r.subdomain,
            websiteTemplateId: r.website_template_id,
            websiteRevision: r.website_revision,
            websiteDocument: r.website_document,
            published: r.published,
          };
        },
      },
      "@/lib/website-templates": catalogue,
      "@/lib/website-template-store": storage,
    });
    const input = {
      templateId: "school",
      document: catalogue.templateDraft("school", "My academy"),
      revision: 0,
      published: false,
      organizationId: orgB,
    };
    await t.test(
      "anonymous users and staff cannot save a website",
      async () => {
        signedIn = false;
        assert.equal(
          (await actions.saveWebsiteTemplateAction(input)).ok,
          false,
        );
        signedIn = true;
        assert.match(
          (await actions.saveWebsiteTemplateAction(input)).error,
          /owner or manager/,
        );
        assert.equal(
          (
            await query(
              "SELECT website_revision FROM business_profiles WHERE organization_id=$1",
              [orgA],
            )
          )[0].website_revision,
          0,
        );
      },
    );
    await query(
      "UPDATE organization_members SET role='owner' WHERE organization_id=$1",
      [orgA],
    );
    await t.test(
      "invalid template/content is rejected before persistence",
      async () => {
        assert.equal(
          (
            await actions.saveWebsiteTemplateAction({
              ...input,
              templateId: "unknown",
            })
          ).ok,
          false,
        );
        assert.equal(
          (
            await actions.saveWebsiteTemplateAction({
              ...input,
              document: { ...input.document, heroImage: "javascript:bad" },
            })
          ).ok,
          false,
        );
      },
    );
    await t.test(
      "owner saves the selected document to their own organization, without publishing or replacing identity",
      async () => {
        const result = await actions.saveWebsiteTemplateAction(input);
        assert.equal(result.ok, true);
        assert.equal(result.data.websiteTemplateId, "school");
        assert.equal(
          result.data.websiteDocument.headline,
          input.document.headline,
        );
        assert.equal(result.data.published, false);
        const [a] = await query(
          "SELECT * FROM business_profiles WHERE organization_id=$1",
          [orgA],
        );
        assert.equal(a.display_name, "Original A");
        assert.equal(a.website_revision, 1);
        const [b] = await query(
          "SELECT * FROM business_profiles WHERE organization_id=$1",
          [orgB],
        );
        assert.equal(b.website_template_id, "");
        assert.equal(b.website_revision, 0);
        assert.ok(invalidated.includes("/sites/template-a"));
      },
    );
    await t.test(
      "reload reads edited content, stale saves are rejected and explicit publication works",
      async () => {
        const stale = await actions.saveWebsiteTemplateAction(input);
        assert.equal(stale.ok, false);
        const updated = await actions.saveWebsiteTemplateAction({
          ...input,
          revision: 1,
          published: true,
          document: { ...input.document, headline: "Edited academy headline" },
        });
        assert.equal(updated.ok, true);
        assert.equal(updated.data.published, true);
        assert.equal(
          updated.data.websiteDocument.headline,
          "Edited academy headline",
        );
        assert.equal(updated.data.websiteRevision, 2);
      },
    );
    await t.test(
      "manager is allowed, all selectable templates can be persisted and the migration reruns safely",
      async () => {
        await query(
          "UPDATE organization_members SET role='manager' WHERE organization_id=$1",
          [orgA],
        );
        let revision = 2;
        for (const template of catalogue.selectableWebsiteTemplates) {
          const result = await actions.saveWebsiteTemplateAction({
            ...input,
            revision,
            templateId: template.id,
            document: catalogue.templateDraft(template.id, "Own brand"),
            published: false,
          });
          assert.equal(result.ok, true, template.id);
          revision++;
        }
        await db.exec(
          readFileSync(
            new URL("../migrations/029_website_templates.sql", import.meta.url),
            "utf8",
          ),
        );
        assert.equal(
          (
            await query(
              "SELECT website_revision FROM business_profiles WHERE organization_id=$1",
              [orgA],
            )
          )[0].website_revision,
          revision,
        );
      },
    );
  } finally {
    await db.close();
  }
});

test("template selection survives auth steps while rejecting unknown ids and external redirects", () => {
  const selection = loadTs("../src/lib/template-selection.ts", {
    "./website-templates": catalogue,
  });
  const old = globalThis.window;
  const items = new Map();
  try {
    globalThis.window = {
      sessionStorage: {
        getItem: (key) => items.get(key) || null,
        setItem: (key, value) => items.set(key, value),
        removeItem: (key) => items.delete(key),
      },
    };
    selection.rememberTemplate("school");
    assert.equal(selection.pendingTemplate(), "school");
    assert.equal(selection.pendingTemplate("church"), "church");
    assert.equal(selection.pendingTemplate("https://evil.example"), "");
    assert.equal(selection.pendingTemplate("blank-website"), "");
    selection.rememberTemplate("blank-landing");
    assert.equal(selection.pendingTemplate(), "school");
    selection.rememberTemplate("unknown");
    assert.equal(selection.pendingTemplate(), "school");
    assert.equal(selection.templateBusinessType("law-firm"), "general");
    assert.equal(selection.templateBusinessType("hair-salon"), "salon");
    assert.equal(selection.templateBusinessType("bridal-aura"), "salon");
    assert.equal(selection.templateBusinessType("nail-culture"), "salon");
    selection.clearPendingTemplate();
    assert.equal(selection.pendingTemplate(), "");
  } finally {
    if (old === undefined) delete globalThis.window;
    else globalThis.window = old;
  }
  assert.equal(selection.pendingTemplate("music-label"), "music-label");
});

test("template-based public sites retain actual booking, product and chat components", () => {
  const { TemplateWebsite } = loadTs(
    "../src/components/templates/TemplateWebsite.tsx",
    {
      "@/lib/website-templates": catalogue,
      react: require("react"),
      "react/jsx-runtime": require("react/jsx-runtime"),
      "./BeautyWebsite": { BeautyWebsite },
      "./LegalWebsite": { LegalWebsite },
      "./DressmakerWebsite": { DressmakerWebsite },
      "./JewelleryWebsite": { JewelleryWebsite },
      "./OccasionWebsite": { OccasionWebsite },
      "./TattooWebsite": { TattooWebsite },
      "./CosmeticsWebsite": { CosmeticsWebsite },
      "./CoffeeWebsite": { CoffeeWebsite },
      "./MedicalWebsite": { MedicalWebsite },
      "./TemplateWebsite.module.css": {
        __esModule: true,
        default: new Proxy({}, { get: (_, key) => String(key) }),
      },
    },
  );
  const empty = () => null;
  const { PublicSiteView } = loadTs(
    "../src/components/public-site/public-site-view.tsx",
    {
      react: require("react"),
      "react/jsx-runtime": require("react/jsx-runtime"),
      "next/navigation": { useRouter: () => ({ push: () => {} }) },
      "@/components/features/product-capabilities": {
        useProductCapabilities: () => ({ aiChatbot: true, aiAssistant: true, whatsappClickToChat: true }),
      },
      "framer-motion": { motion: {}, AnimatePresence: empty },
      "lucide-react": require("lucide-react"),
      "@/lib/actions/public-website-request-actions": {
        submitBeautyWebsiteRequestAction: async () => ({ ok: false }),
      },
      "@/components/templates/TemplateWebsite": { TemplateWebsite },
      "@/components/chatbot/WebsiteChat": {
        WebsiteChat: () =>
          createElement("div", { "data-general-chatbot": true }),
      },
      "@/components/templates/PublishedSiteMetrics": loadTs(
        "../src/components/templates/PublishedSiteMetrics.tsx",
        { react: require("react") },
      ),
      "@/lib/website-templates": catalogue,
      "@/lib/ai/availability": { RECEPTIONIST_PAUSED: true },
      "./public-booking-form": {
        PublicBookingForm: (props) =>
          createElement("form", { "data-existing-booking-mode": props.mode }),
      },
      "./chat-widget": {
        ChatWidget: () =>
          createElement("div", { "data-existing-scripted-chat": true }),
      },
      "./site-ai-chat": {
        SiteAiChat: () =>
          createElement("div", { "data-existing-ai-chat": true }),
      },
      "./site-sections": {
        FaqSection: empty,
        GallerySection: empty,
        HoursLocationSection: empty,
        TrustBar: empty,
      },
      "./social-icons": {
        InstagramIcon: empty,
        TikTokIcon: empty,
        FacebookIcon: empty,
        SnapchatIcon: empty,
      },
      "@/lib/format": {
        formatKobo: (v) => `NGN ${v / 100}`,
        initials: () => "",
      },
      "@/lib/contact": {
        waLink: () => "",
        telLink: () => "",
        mailLink: () => "",
        textOnColor: () => "#ffffff",
      },
      "@/lib/fonts": {
        getSiteFontPair: () => ({ displayVar: "serif", bodyVar: "sans-serif" }),
      },
    },
  );
  const props = {
    pagePath: "services",
    profile: {
      websiteTemplateId: "hair-salon",
      websiteDocument: (() => {
        const old = catalogue.templateDraft("hair-salon");
        delete old.beauty;
        return old;
      })(),
      themeColor: "#234567",
      displayName: "Own business",
      phone: "",
      email: "",
      address: "",
      city: "",
      state: "",
    },
    services: [
      {
        id: "real-service",
        name: "Existing service",
        description: "Your real service",
        priceKobo: 100000,
        durationMin: 30,
        active: true,
      },
    ],
    products: [
      {
        id: "real-product",
        name: "Existing product",
        priceKobo: 20000,
        active: true,
      },
    ],
    testimonials: [],
    subdomain: "own-business",
    mode: "live",
  };
  const html = renderToStaticMarkup(createElement(PublicSiteView, props));
  assert.ok(html.includes("Existing service"));
  assert.ok(html.includes("Existing product"));
  assert.ok(html.includes('data-existing-booking-mode="live"'));
  assert.ok(html.includes("data-existing-scripted-chat"));
  const ai = renderToStaticMarkup(
    createElement(PublicSiteView, {
      ...props,
      aiAssistant: {
        enabled: true,
        packLabel: "Enabled pack",
        greeting: "Hello",
      },
    }),
  );
  assert.ok(
    !ai.includes("data-existing-ai-chat"),
    "paused receptionist must not render a live call assistant",
  );
  const preview = renderToStaticMarkup(
    createElement(PublicSiteView, { ...props, mode: "preview" }),
  );
  assert.ok(preview.includes('data-existing-booking-mode="preview"'));
  assert.ok(!preview.includes("data-existing-scripted-chat"));
});

test("beauty atelier is editable, keeps its design through parsing and renders its own homepage and service routes", () => {
  const template = catalogue.getWebsiteTemplate("beauty-atelier");
  assert.equal(template.document.beauty.design, "atelier");
  const draft = catalogue.parseWebsiteDocument(
    catalogue.templateDraft(template.id, "My Beauty Studio"),
  );
  assert.equal(draft.beauty.design, "atelier");
  assert.equal(draft.brandName, "My Beauty Studio");
  const html = renderToStaticMarkup(
    createElement(BeautyWebsite, { document: draft }),
  );
  for (const text of [
    "Our signature edit",
    "My Beauty Studio",
  ])
    assert.ok(html.includes(text));
  assert.ok(!html.includes("Your clients’ words belong here."));
  assert.ok(html.includes("/services/skin-ritual"));
  const service = renderToStaticMarkup(
    createElement(BeautyWebsite, {
      document: draft,
      pagePath: "services/skin-ritual",
    }),
  );
  assert.ok(service.includes("The skin ritual"));
  assert.ok(service.includes("/book?service=skin-ritual"));
});

test("Velour is an independent editable salon design with working service routes", () => {
  const template = catalogue.getWebsiteTemplate("salon-luxe");
  assert.equal(template.document.beauty.design, "luxe");
  const draft = catalogue.parseWebsiteDocument(
    catalogue.templateDraft("salon-luxe", "My Salon"),
  );
  assert.equal(draft.beauty.design, "luxe");
  assert.equal(draft.brandName, "My Salon");
  const html = renderToStaticMarkup(
    createElement(BeautyWebsite, { document: draft, template, preview: true }),
  );
  for (const text of [
    "Our signature services",
    "Ready for your next chapter?",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes("/services/signature-cut"));
  assert.ok(html.includes("/book?service=signature-cut"));
  assert.ok(
    html.includes("https://business.jktl.com.ng/login?template=salon-luxe"),
  );
  assert.notEqual(draft, catalogue.getWebsiteTemplate("hair-salon").document);
});

test("Crown & Blade preserves its barber design and original booking/gallery content", () => {
  const template = catalogue.getWebsiteTemplate("barber-monochrome");
  const draft = catalogue.parseWebsiteDocument(
    catalogue.templateDraft(template.id, "My Barbershop"),
  );
  assert.equal(draft.beauty.design, "barber");
  assert.equal(draft.brandName, "My Barbershop");
  assert.equal(draft.seoTitle, "Precision cuts & beard care | My Barbershop");
  const html = renderToStaticMarkup(
    createElement(BeautyWebsite, { template, document: draft, preview: true }),
  );
  for (const text of [
    "Our signature services",
    "The art of the craft",
    "Barbershop work gallery",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes("/services/traditional-shave"));
  assert.ok(html.includes("/book?service=traditional-shave"));
  assert.ok(
    html.includes(
      "https://business.jktl.com.ng/login?template=barber-monochrome",
    ),
  );
  assert.ok(!html.includes("20%"));
});

test("Solace spa supports editable packages and care-note pages without a separate publishing system", () => {
  const template = catalogue.getWebsiteTemplate("spa-solace");
  const draft = catalogue.parseWebsiteDocument(
    catalogue.templateDraft(template.id, "My Spa"),
  );
  assert.equal(draft.beauty.design, "spa");
  assert.equal(
    draft.offerings.filter((o) => o.category === "Package").length,
    3,
  );
  const path = catalogue.beautyNotePath(draft.faqs[0].question, 0);
  assert.ok(catalogue.beautyPagePaths(draft).includes(path));
  assert.ok(
    catalogue
      .beautyPageMeta(draft, path)
      .title.includes(draft.faqs[0].question),
  );
  const html = renderToStaticMarkup(
    createElement(BeautyWebsite, { template, document: draft, preview: true }),
  );
  for (const text of [
    "Featured rituals",
    "Our beauty packages",
    "Make an appointment request",
    "Notes on beauty &amp; care",
    "My Spa",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes("/book?service=renew-package"));
  const article = renderToStaticMarkup(
    createElement(BeautyWebsite, { template, document: draft, pagePath: path }),
  );
  assert.ok(article.includes(draft.faqs[0].question));
  assert.ok(article.includes("Start with a conversation."));
  const edited = structuredClone(draft);
  edited.faqs[0].answer = "Updated care article content.";
  assert.ok(
    renderToStaticMarkup(
      createElement(BeautyWebsite, {
        template,
        document: catalogue.parseWebsiteDocument(edited),
        pagePath: path,
      }),
    ).includes("Updated care article content."),
  );
  const duplicate = structuredClone(draft);
  duplicate.faqs[1].question = duplicate.faqs[0].question;
  assert.throws(
    () => catalogue.parseWebsiteDocument(duplicate),
    /unique care-note titles/,
  );
});

test("editorial legal design preserves editable profiles and supports practice/insight metadata", () => {
  const t = catalogue.getWebsiteTemplate("law-firm-counsel");
  const d = catalogue.parseWebsiteDocument(
    catalogue.templateDraft(t.id, "My Firm"),
  );
  assert.equal(d.design, "legal");
  assert.equal(d.demoContent, true);
  assert.ok(
    catalogue.beautyPagePaths(d).includes("practice-areas/business-law"),
  );
  assert.ok(
    catalogue
      .beautyPagePaths(d)
      .includes("insights/preparing-for-a-first-legal-consultation"),
  );
  assert.ok(
    catalogue
      .beautyPageMeta(d, "practice-areas/business-law")
      .title.includes("Business law"),
  );
  for (const path of [
    "",
    "about",
    "practice-areas",
    "practice-areas/business-law",
    "attorneys",
    "insights",
    "insights/preparing-for-a-first-legal-consultation",
    "contact",
  ]) {
    const html = renderToStaticMarkup(
      createElement(LegalWebsite, {
        template: t,
        document: d,
        preview: true,
        pagePath: path,
      }),
    );
    assert.ok(html.includes("My Firm"));
    assert.ok(html.includes("Sign in to JKTL Business"));
    assert.ok(!html.includes("undefined"));
  }
  const edited = structuredClone(d);
  edited.gallery[0].alt = "Our lawyer";
  edited.gallery[0].category = "Our practice";
  edited.demoContent = false;
  const saved = catalogue.parseWebsiteDocument(edited);
  const html = renderToStaticMarkup(
    createElement(LegalWebsite, {
      template: t,
      document: saved,
      pagePath: "attorneys",
    }),
  );
  assert.ok(html.includes("Our lawyer"));
  assert.ok(html.includes("Our practice"));
  assert.ok(!html.includes("Editable sample profiles"));
});

test("dressmaker starter round-trips editable content and never invents live contact details or reviews", () => {
  const template = catalogue.getWebsiteTemplate("dressmaker-atelier");
  assert.ok(template);
  const d = catalogue.templateDraft(template.id, "My Atelier");
  assert.equal(d.design, "dressmaker");
  assert.equal(d.brandName, "My Atelier");
  assert.deepEqual(catalogue.parseWebsiteDocument(d), d);
  assert.equal(d.offerings.length, 4);
  const html = renderToStaticMarkup(
    createElement(DressmakerWebsite, { template, document: d, preview: true }),
  );
  assert.equal((html.match(/<h1/g) || []).length, 1);
  assert.match(html, /Made to be/);
  assert.match(html, /href="\/collection\/the-ivory-story"/);
  assert.doesNotMatch(html, /Stories from the fitting room/);
  const contact = renderToStaticMarkup(
    createElement(DressmakerWebsite, {
      template,
      document: d,
      preview: true,
      pagePath: "contact",
    }),
  );
  assert.match(contact, /No enquiry is sent/);
  assert.ok(!html.includes("wix.com"));
  const live = renderToStaticMarkup(
    createElement(DressmakerWebsite, {
      template,
      pagePath: "gallery",
      document: {
        ...d,
        demoContent: false,
        reviews: [
          {
            name: "Actual Client",
            quote: "A thoughtful fitting experience.",
            rating: 5,
          },
        ],
      },
      contact: {
        email: "atelier@example.test",
        phone: "+2348000000000",
        city: "Lagos",
      },
    }),
  );
  assert.match(live, /mailto:atelier@example.test/);
  assert.match(live, /Actual Client/);
  const edited = {
    ...d,
    offerings: d.offerings.map((v, i) =>
      i
        ? v
        : {
            ...v,
            title: "My bridal collection",
            image: "https://example.test/bridal.jpg",
            price: "Enquire",
          },
    ),
  };
  assert.equal(
    catalogue.parseWebsiteDocument(edited).offerings[0].title,
    "My bridal collection",
  );
});

test("all website templates have real routes; landing pages remain single-page", () => {
  for (const t of catalogue.websiteTemplates) {
    const paths = catalogue.websitePagePaths(t);
    assert.equal(new Set(paths).size, paths.length, t.id);
    if (catalogue.templatePageKind(t) === "landing") {
      assert.deepEqual(paths, [""], t.id);
      continue;
    }
    assert.ok(paths.length >= 3, t.id);
    const titles = paths.map(
      (p) => catalogue.websitePageMeta(t, t.document, p).title,
    );
    assert.equal(
      new Set(titles).size,
      titles.length,
      t.id + " metadata titles",
    );
    for (const p of paths) {
      const m = catalogue.websitePageMeta(t, t.document, p);
      assert.ok(m.title && m.description);
      assert.ok(m.description.length <= 160);
      assert.equal(
        catalogue.websitePageHref("/sites/my-site", p),
        "/sites/my-site" + (p ? "/" + p : ""),
      );
    }
  }
  assert.ok(
    catalogue
      .websitePagePaths(catalogue.getWebsiteTemplate("dressmaker-atelier"))
      .includes("collection/the-ivory-story"),
  );
});

test("luxury jewellery supports editable categories and real product pages without a fake checkout", () => {
  const t = catalogue.getWebsiteTemplate("jewellery-luxe"),
    d = catalogue.templateDraft(t.id, "My jewellery boutique");
  assert.deepEqual(catalogue.parseWebsiteDocument(d), d);
  assert.equal(d.design, "jewellery");
  assert.deepEqual(
    catalogue.jewelleryCategories(d).map((c) => c.name),
    ["Earrings", "Necklaces", "Rings"],
  );
  for (const path of catalogue.websitePagePaths(t, d)) {
    const html = renderToStaticMarkup(
      createElement(JewelleryWebsite, {
        template: t,
        document: d,
        pagePath: path,
        basePath: "/template-canvas/" + t.id,
        preview: true,
      }),
    );
    assert.equal((html.match(/<h1/g) || []).length, 1, path);
    assert.ok(!html.includes("wix.com"));
    assert.ok(!html.includes("checkout"));
  }
  const category = renderToStaticMarkup(
    createElement(JewelleryWebsite, {
      template: t,
      document: d,
      pagePath: "shop/rings",
      preview: true,
    }),
  );
  assert.match(category, /The Lightcatcher Ring/);
  assert.doesNotMatch(category, /The Ripple Hoops/);
  assert.match(category, /Enquire for price/);
  const bad = {
    ...d,
    offerings: d.offerings.map((p, i) =>
      i === 1 ? { ...p, title: d.offerings[0].title } : p,
    ),
  };
  assert.throws(() => catalogue.parseWebsiteDocument(bad), /unique/);
  const custom = {
    ...d,
    offerings: d.offerings.map((p, i) =>
      i ? p : { ...p, category: "Brooches", price: "Enquire for sizing" },
    ),
  };
  assert.equal(
    catalogue.parseWebsiteDocument(custom).offerings[0].category,
    "Brooches",
  );
  assert.ok(catalogue.websitePagePaths(t, custom).includes("shop/brooches"));
  const contact = renderToStaticMarkup(
    createElement(JewelleryWebsite, {
      template: t,
      document: d,
      pagePath: "contact",
      preview: true,
    }),
  );
  assert.match(contact, /Preview only/);
  assert.doesNotMatch(contact, /example.com|@nacre/);
});
