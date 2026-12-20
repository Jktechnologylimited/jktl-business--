/* eslint-disable @typescript-eslint/no-require-imports -- isolated CommonJS browser fixture follows the existing webpack harness. */
// Real image fields and renderer, isolated media actions. No database or object-storage writes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jktl-website-image-upload-"));
const file = (name, source) => { const location = path.join(dir, name); fs.writeFileSync(location, source); return location; };
const loader = file("ts.cjs", `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;`);
const css = file("css.cjs", `module.exports=source=>'export default '+JSON.stringify(Object.fromEntries([...source.matchAll(/\\.([a-zA-Z_][a-zA-Z0-9_-]*)/g)].map(match=>[match[1],match[1]])));`);
const actions = file("actions.js", `window.uploads=[];window.rejectUpload=false;export async function uploadWebsiteImageAction(form){if(window.rejectUpload)return{ok:false,error:'Your storage quota is full.'};const file=form.get('file'),bitmap=await createImageBitmap(file);const asset={id:String(window.uploads.length+1),url:'https://media.example.test/'+(window.uploads.length+1)+'.webp',width:bitmap.width,height:bitmap.height,mime:file.type,alt:form.get('alt')};window.uploads.push({asset,siteId:form.get('siteId'),size:file.size});bitmap.close();return{ok:true,data:asset};}export async function listWebsiteImagesAction(siteId){window.listedSiteId=siteId;return{ok:true,data:window.uploads.filter(item=>item.siteId===siteId).map(item=>item.asset)}}`);
const entry = file("entry.js", `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ImageUploadField,WebsiteImageProvider,withWebsiteImage}from${JSON.stringify(path.join(root,"src/components/website/image-upload-field.tsx"))};import{BeautyFields}from${JSON.stringify(path.join(root,"src/components/templates/BeautyFields.tsx"))};import{WebsiteFields}from${JSON.stringify(path.join(root,"src/components/support/website-fields.tsx"))};import{TemplateWebsite}from${JSON.stringify(path.join(root,"src/components/templates/TemplateWebsite.tsx"))};import{getWebsiteTemplate,templateDraft,parseWebsiteDocument}from${JSON.stringify(path.join(root,"src/lib/website-templates.ts"))};function Harness(){const[doc,setDoc]=useState(()=>templateDraft(new URLSearchParams(location.search).get('template')||'aurelia-med-spa','Upload Clinic'));const[pending,setPending]=useState(false);const[scopeSite,setScopeSite]=useState('');const[saved,setSaved]=useState('');const[saveError,setSaveError]=useState('');const params=new URLSearchParams(location.search);return React.createElement(WebsiteImageProvider,{siteId:scopeSite||params.get('site')||'primary',mode:params.has('unsupported')?'unsupported':'live',onPendingChange:setPending},React.createElement('main',{style:{maxWidth:900,margin:'auto',padding:12}},React.createElement(ImageUploadField,{label:'Hero photograph',value:doc.heroImage,alt:doc.imageMetadata?.[doc.heroImage]?.alt||'',onChange:(url,alt)=>setDoc(current=>withWebsiteImage(current,{...current,heroImage:url},url,alt))}),React.createElement('label',null,'Website headline',React.createElement('input',{value:doc.headline,onChange:event=>setDoc(current=>({...current,headline:event.target.value}))})),React.createElement('button',{disabled:pending,onClick:()=>{try{setSaved(JSON.stringify(parseWebsiteDocument(doc)));setSaveError('')}catch(error){setSaveError(error.message)}}},'Save website'),React.createElement('button',{onClick:()=>setScopeSite('1950be57-33d1-40b6-bc92-4994b4996548')},'Switch website scope'),React.createElement('output',{id:'pending'},String(pending)),React.createElement('output',{id:'saved'},saved),React.createElement('output',{id:'save-error'},saveError),React.createElement('output',{id:'document'},JSON.stringify(doc)),React.createElement(BeautyFields,{value:doc,onChange:setDoc}),React.createElement('section',{id:'rendered'},React.createElement(TemplateWebsite,{template:getWebsiteTemplate(params.get('template')||'aurelia-med-spa'),document:doc,contact:{displayName:'Upload Clinic'}})),React.createElement('section',{id:'support'},React.createElement(WebsiteFields,{value:doc,onChange:setDoc}))))}createRoot(document.getElementById('app')).render(React.createElement(Harness));`);
const { webpack } = require("next/dist/compiled/webpack/webpack");
webpack({
  mode: "development", plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })], entry, output: { path: dir, filename: "bundle.js" }, devtool: false,
  module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: loader }, { test: /\.module\.css$/, use: css }] },
  resolve: { extensions: [".tsx", ".ts", ".js", ".json"], modules: [path.join(root, "node_modules"), "node_modules"], alias: { "@/lib/actions/website-media-actions": actions, "@": path.join(root, "src") } },
}, async (error, stats) => {
  if (error || stats.hasErrors()) { console.error(error || stats.toString({ all: false, errors: true })); process.exitCode = 1; return; }
  const photo = fs.readFileSync(path.join(root, "public/template-photos/african/spa-care.jpg"));
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, "http://fixture").pathname;
    if (pathname === "/bundle.js") { response.setHeader("Content-Type", "text/javascript"); response.end(fs.readFileSync(path.join(dir, "bundle.js"))); return; }
    if (pathname.startsWith("/template-")) { response.setHeader("Content-Type", "image/jpeg"); response.end(photo); return; }
    response.setHeader("Content-Type", "text/html;charset=utf-8");
    response.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;font-family:Arial}input,select,textarea{max-width:100%}fieldset{min-width:0}output{display:none}button{min-height:44px}canvas,img{max-width:100%;height:auto}</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } });
      const errors = [];
      page.on("pageerror", error => { errors.push(error.message); console.error("Browser error:", error.message); });
      page.setDefaultTimeout(10000);
      await page.route("https://media.example.test/**", route => route.fulfill({ status: 200, contentType: "image/jpeg", body: photo }));
      const siteId = width === 1440 ? "primary" : "b1a79f99-d8c5-4aeb-bbca-29c6e5302c86";
      await page.goto(`http://127.0.0.1:${server.address().port}/?site=${siteId}`);
      const hero = page.getByRole("group", { name: "Hero photograph", exact: true }).first();
      await hero.getByLabel("Choose Hero photograph", { exact: true }).setInputFiles({ name: "phone-photo.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([photo, Buffer.alloc(4 * 1024 * 1024)]) });
      await hero.getByRole("img", { name: "Preview of Hero photograph" }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Save website", exact: true }).isDisabled(), true);
      await hero.getByLabel("Image description (alternative text)", { exact: true }).fill("A welcoming skin care consultation room");
      await hero.getByLabel("Crop shape", { exact: true }).selectOption("1");
      await hero.getByLabel("Zoom", { exact: true }).fill("1.5");
      await hero.getByLabel("Horizontal position", { exact: true }).fill("25");
      await hero.getByLabel("Vertical position", { exact: true }).fill("75");
      await page.getByLabel("Website headline", { exact: true }).fill("Care built around your goals");
      await hero.getByRole("button", { name: "Use image", exact: true }).click();
      await page.waitForFunction(() => window.uploads.length === 1 && document.querySelector("#pending").textContent === "false");
      const upload = await page.evaluate(() => window.uploads[0]);
      assert.equal(upload.siteId, siteId);
      assert.equal(upload.asset.width, upload.asset.height);
      assert.equal(upload.asset.mime, "image/webp");
      assert.ok(upload.size <= 3 * 1024 * 1024);
      assert.equal(upload.asset.alt, "A welcoming skin care consultation room");
      await page.getByRole("button", { name: "Save website", exact: true }).click();
      const saved = JSON.parse(await page.locator("#saved").textContent());
      assert.equal(saved.heroImage, upload.asset.url);
      assert.equal(saved.imageMetadata[upload.asset.url].alt, upload.asset.alt);
      assert.equal(saved.headline, "Care built around your goals");
      assert.ok(!JSON.stringify(saved).includes("data:image"));
      assert.ok(!JSON.stringify(saved).includes("blob:"));
      assert.equal(await page.locator("#save-error").textContent(), "");
      await page.locator('#rendered img[alt="A welcoming skin care consultation room"]').first().waitFor();
      // Clicking an existing preview opens the native device picker.
      const picker = page.waitForEvent("filechooser");
      await hero.getByRole("button", { name: "Replace Hero photograph", exact: true }).click();
      await (await picker).setFiles({ name: "replacement.png", mimeType: "image/png", buffer: photo });
      await hero.getByRole("button", { name: "Cancel", exact: true }).click();
      assert.equal(JSON.parse(await page.locator("#document").textContent()).heroImage, upload.asset.url);
      // Reuse a website-scoped asset in an existing service location.
      const service = page.getByRole("group", { name: "Service photograph", exact: true }).first();
      await service.getByRole("button", { name: "Choose uploaded image", exact: true }).click();
      await service.getByRole("button", { name: "Use " + upload.asset.alt, exact: true }).click();
      assert.equal(await page.evaluate(() => window.listedSiteId), siteId);
      assert.equal(JSON.parse(await page.locator("#document").textContent()).offerings[0].image, upload.asset.url);
      // A rejected upload preserves the old document and can be cancelled.
      await page.evaluate(() => { window.rejectUpload = true; });
      await hero.getByLabel("Choose Hero photograph", { exact: true }).setInputFiles({ name: "quota.jpg", mimeType: "image/jpeg", buffer: photo });
      await hero.getByRole("button", { name: "Use image", exact: true }).click();
      await hero.getByRole("alert").filter({ hasText: "Your storage quota is full." }).waitFor();
      assert.equal(JSON.parse(await page.locator("#document").textContent()).heroImage, upload.asset.url);
      await hero.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.evaluate(() => { window.rejectUpload = false; });
      // Removing one reference leaves the shared photograph on the service.
      await hero.getByRole("button", { name: "Remove", exact: true }).click();
      await page.getByRole("button", { name: "Save website", exact: true }).click();
      const removed = JSON.parse(await page.locator("#saved").textContent());
      assert.equal(removed.heroImage, "");
      assert.equal(removed.offerings[0].image, upload.asset.url);
      assert.ok(removed.imageMetadata[upload.asset.url]);
      // Desktop drag/drop follows the same upload path, with a faithful local canvas preview.
      if (width === 1440) {
        await hero.locator("div").first().evaluate((element, bytes) => {
          const transfer = new DataTransfer();
          transfer.items.add(new File([new Uint8Array(bytes)], "dropped.jpg", { type: "image/jpeg" }));
          element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
        }, [...photo]);
        await hero.getByRole("img", { name: "Preview of Hero photograph" }).waitFor();
        await hero.getByRole("button", { name: "Use image", exact: true }).click();
        await page.waitForFunction(() => window.uploads.length === 2);
      }
      const about = page.getByRole("group", { name: "About page photograph", exact: true }).first();
      await about.getByRole("button", { name: "Choose uploaded image", exact: true }).click();
      await about.getByRole("button", { name: "Use " + upload.asset.alt, exact: true }).click();
      assert.equal(JSON.parse(await page.locator("#document").textContent()).beauty.aboutImage, upload.asset.url);
      const gallery = page.locator("#support").getByRole("group", { name: "Gallery photograph 1", exact: true });
      await gallery.getByRole("button", { name: "Remove", exact: true }).click();
      await page.getByRole("button", { name: "Save website", exact: true }).click();
      const galleryRemoved = JSON.parse(await page.locator("#saved").textContent());
      assert.equal(galleryRemoved.gallery[0].src, "");
      assert.equal(galleryRemoved.gallery[0].alt, "");
      assert.equal(await page.locator("#save-error").textContent(), "");
      const customerImageInputs = await page.locator('input:not([type="file"]),textarea').evaluateAll(inputs => inputs.filter(input => /image.*url|photo.*url|https image/i.test(input.getAttribute("aria-label") || "")).length);
      assert.equal(customerImageInputs, 0);
      assert.deepEqual(errors, []);
      await hero.screenshot({ path: path.join(dir, `image-editor-${width}.png`) });
      // A website change remounts local selections and cached libraries.
      await hero.getByLabel("Choose Hero photograph", { exact: true }).setInputFiles({ name: "pending-scope.jpg", mimeType: "image/jpeg", buffer: photo });
      await hero.getByRole("button", { name: "Use image", exact: true }).waitFor();
      await page.getByRole("button", { name: "Switch website scope", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("#pending").textContent === "false");
      assert.equal(await hero.getByRole("button", { name: "Use image", exact: true }).count(), 0);
      await hero.getByRole("button", { name: "Choose uploaded image", exact: true }).click();
      await hero.getByText("No uploaded photographs for this website yet.", { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.listedSiteId), "1950be57-33d1-40b6-bc92-4994b4996548");
      // Without an owner scope, this interface never starts an upload or lists assets.
      await page.goto(`http://127.0.0.1:${server.address().port}/?unsupported=1`);
      assert.equal(await page.getByRole("group", { name: "Hero photograph", exact: true }).first().getByLabel("Choose Hero photograph", { exact: true }).isDisabled(), true);
      assert.equal(await page.getByRole("button", { name: "Choose uploaded image", exact: true }).count(), 0);
      assert.equal(await page.evaluate(() => window.uploads.length), 0);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`Website image editor ${width}px: device upload, crop, alt, hosted save, renderer, scoped library, quota error, replace, remove${width === 1440 ? ", drag/drop" : ""} passed.`);
    }
    for (const [template, label, key] of [["eclat-tress", "First photograph", "comparison"], ["ellie-ink", "Guest visit photograph", "guestSpots"]]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
      await page.route("https://media.example.test/**", route => route.fulfill({ status: 200, contentType: "image/jpeg", body: photo }));
      await page.goto(`http://127.0.0.1:${server.address().port}/?template=${template}`);
      const field = page.getByRole("group", { name: label, exact: true }).first();
      await field.getByLabel("Choose " + label, { exact: true }).setInputFiles({ name: "client-photo.jpg", mimeType: "image/jpeg", buffer: photo });
      await field.getByRole("button", { name: "Use image", exact: true }).click();
      await page.waitForFunction(() => window.uploads.length === 1 && document.querySelector("#pending").textContent === "false");
      await page.getByRole("button", { name: "Save website", exact: true }).click();
      const saved = JSON.parse(await page.locator("#saved").textContent());
      assert.equal(key === "comparison" ? saved.beauty.comparison.leftImage : saved.beauty.guestSpots[0].image, "https://media.example.test/1.webp");
      assert.equal(await page.locator("#save-error").textContent(), "");
      await page.close();
      console.log(`${template}: existing ${key} photograph upload saved.`);
    }
    console.log(`Browser artifacts: ${dir}`);
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
});
