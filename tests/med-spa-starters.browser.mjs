import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync } from "node:fs";
import * as catalogue from "../src/lib/website-templates.ts";

// Local production builds only. Preview submissions must never send real requests.
const origins = (process.env.MED_SPA_ORIGINS || "http://localhost:3181,http://localhost:3182").split(",");
const output = process.env.MED_SPA_ARTIFACTS || "/tmp/jktl-med-spa-starters";
mkdirSync(output, { recursive: true });
const ids = ["aurelia-med-spa", "verve-aesthetics", "soma-skin-wellness"];
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  for (const origin of origins) {
    const app = new URL(origin).port === "3181" ? "main" : "business";
    for (const id of ids) {
      const template = catalogue.getWebsiteTemplate(id);
      // Inspect the server HTML independently of hydration and the browser preview.
      for (const path of catalogue.websitePagePaths(template)) {
        const response = await fetch(`${origin}/template-canvas/${id}${path ? "/" + path : ""}`);
        assert.equal(response.status, 200, id + "/" + path);
        const html = await response.text();
        assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, id + "/" + path);
        assert.ok(html.includes(template.document.brandName.replaceAll("&", "&amp;")));
      }
      for (const width of [1440, 390, 320]) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" }), errors = [];
        page.setDefaultTimeout(15000);
        page.on("pageerror", error => errors.push(error.message));
        await page.goto(`${origin}/template-canvas/${id}`);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator("h1").count(), 1);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, id + " overflow " + width);
        assert.equal(await page.locator("[data-medical-variant]").getAttribute("data-medical-variant"), template.document.medicalVariant);
        assert.equal(await page.locator("[data-medical-layout-version]").getAttribute("data-medical-layout-version"), "2");
        const compositions = { "aurelia-med-spa": "editorial-spread", "verve-aesthetics": "consultation-studio", "soma-skin-wellness": "wellness-journal" };
        assert.equal(await page.locator("[data-medical-composition]").getAttribute("data-medical-composition"), compositions[id]);
        await page.locator("img").evaluateAll(async images => {
          for (const image of images) image.loading = "eager";
          await Promise.all(images.map(image => image.decode().catch(() => undefined)));
        });
        if (id === "verve-aesthetics") {
          const options = page.getByRole("group", { name: "Explore consultation options" });
          const answer = page.locator('[aria-live="polite"]').first();
          const before = await answer.innerText();
          await options.getByRole("button").nth(1).click();
          assert.equal(await options.getByRole("button").nth(1).getAttribute("aria-pressed"), "true");
          assert.notEqual(await answer.innerText(), before);
          await options.getByRole("button").first().focus();
          await page.keyboard.press("Enter");
          assert.equal(await options.getByRole("button").first().getAttribute("aria-pressed"), "true");
        }
        await page.screenshot({ path: `${output}/${app}-${id}-${width}.png`, fullPage: true });
        if (width === 1440) await page.screenshot({ path: `${output}/${app}-${id}-desktop.png` });
        if (id === "soma-skin-wellness") {
          const controls = page.getByRole("group", { name: "Explore care steps" });
          await controls.getByRole("button", { name: "Plan 02" }).click();
          assert.equal(await controls.getByRole("button", { name: "Plan 02" }).getAttribute("aria-pressed"), "true");
          await controls.getByRole("button", { name: "Choose 03" }).focus();
          await page.keyboard.press("Enter");
          assert.equal(await controls.getByRole("button", { name: "Choose 03" }).getAttribute("aria-pressed"), "true");
        }
        if (width < 900) await page.getByRole("button", { name: "Open menu", exact: true }).click();
        await page.getByRole("navigation", { name: "Main website navigation" }).getByText("FAQs", { exact: true }).click();
        await page.waitForURL("**/faqs");
        await page.locator("details summary").first().click();
        assert.equal(await page.locator("details[open]").count(), 1);
        await page.goto(`${origin}/template-canvas/${id}/services`);
        await page.getByRole("link", { name: "Explore treatment" }).first().click();
        await page.waitForURL("**/services/consultation");
        assert.equal(await page.locator("h1").count(), 1);
        await page.goto(`${origin}/template-canvas/${id}/book`);
        for (const [name, value] of [["name", "Preview Visitor"], ["email", "preview@example.test"], ["phone", "08000000000"], ["date", "2027-01-10"], ["time", "10:00"]]) await page.locator(`input[name="${name}"]`).fill(value);
        await page.locator('select[name="service"]').selectOption({ index: 1 });
        await page.locator('form button[type="submit"]').click();
        const alert = page.locator('form [role="alert"]');
        await alert.waitFor();
        assert.match(await alert.innerText(), /No request was sent/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        assert.deepEqual(errors, []);
        await page.close();
        console.log(`${app}: ${id}, ${width}px: layout, FAQ, service links, consultation form and console passed.`);
      }
      const page = await browser.newPage();
      const response = await page.goto(`${origin}/templates/${id}`);
      assert.equal(response.status(), 200);
      if (app === "main") assert.equal(await page.locator("h1").count(), 1);
      else await page.frameLocator("iframe").locator("h1").waitFor();
      const selections = await page.locator('a[href*="template="]').evaluateAll(links => links.map(link => link.href));
      assert.ok(selections.some(link => new URL(link).searchParams.get("template") === id));
      if (app === "main") assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://jktl.com.ng/templates/" + id);
      await page.close();
    }
    if (app === "main") {
      const xml = await (await fetch(origin + "/sitemap.xml")).text();
      for (const id of ids) assert.ok(xml.includes("https://jktl.com.ng/templates/" + id), id + " sitemap");
    }
  }
  if (process.env.CAPTURE_MED_SPA_THUMBNAILS === "1") for (const id of ids) {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, reducedMotion: "reduce" });
    await page.goto(origins[0] + "/template-canvas/" + id);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => Array.from(document.images).filter(image => { const rect = image.getBoundingClientRect(); return rect.top < innerHeight && rect.bottom > 0 && rect.width > 0; }).every(image => image.complete && image.naturalWidth > 0));
    const thumbnail = new URL("../../jktl-main/public/template-previews/" + id + ".jpg", import.meta.url);
    await page.screenshot({ path: thumbnail.pathname, type: "jpeg", quality: 80, clip: { x: 0, y: 0, width: 1000, height: 676 } });
    copyFileSync(thumbnail, new URL("../public/template-previews/" + id + ".jpg", import.meta.url));
    await page.close();
  }
} finally { await browser.close(); }
