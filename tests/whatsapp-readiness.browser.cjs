/* eslint-disable @typescript-eslint/no-require-imports -- Isolated mocked browser fixture. */
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."), dir = fs.mkdtempSync(path.join(root, "../scratch/whatsapp-readiness-"));
const file = (name, body) => { const target = path.join(dir, name); fs.writeFileSync(target, body); return target; };
const loader = file("loader.cjs", `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText`);
const link = file("link.js", "import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children)}");
const actions = file("actions.js", `window.fixture={saves:[],disconnects:[],stale:false};export async function requestWhatsappSetupAction(input){window.fixture.saves.push(input);if(window.fixture.stale)return{ok:false,error:'Reload the WhatsApp setup; access or settings changed.'};return{ok:true,data:{state:'pending_setup',...input,revision:input.revision+1,updatedAt:new Date().toISOString()}}}export async function disconnectWhatsappSetupAction(revision){window.fixture.disconnects.push(revision);return{ok:true,data:{state:'disconnected',businessAccountId:'',phoneNumberId:'',revision:revision+1,updatedAt:new Date().toISOString()}}}`);
const entry = file("entry.js", `import React from 'react';import{createRoot}from'react-dom/client';import{WhatsappConnectionSettings}from${JSON.stringify(path.join(root, "src/components/settings/whatsapp-connection.tsx"))};createRoot(document.getElementById('app')).render(React.createElement('main',{className:'p-4'},React.createElement(WhatsappConnectionSettings,{initial:{state:'not_requested',businessAccountId:'',phoneNumberId:'',revision:0,updatedAt:null},reason:'WhatsApp automation is disabled. Click-to-chat works separately without automated replies or AI.'})));`);
require("next/dist/compiled/webpack/webpack").webpack({ mode: "development", entry, output: { path: dir, filename: "bundle.js" }, module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: loader }] }, resolve: { extensions: [".tsx", ".ts", ".js"], modules: [path.join(root, "node_modules"), "node_modules"], alias: { "next/link": link, "@/lib/actions/whatsapp-connection-actions": actions, "@": path.join(root, "src") } }, devtool: false }, async (error, stats) => {
  if (error || stats.hasErrors()) { console.error(error || stats.toString({ all: false, errors: true })); process.exitCode = 1; return; }
  const stylesheet = path.join(root, "src/app/globals.css"), { css } = await require("postcss")([require("@tailwindcss/postcss")({ base: root })]).process(fs.readFileSync(stylesheet, "utf8"), { from: stylesheet });
  const server = http.createServer((req, res) => { res.setHeader("Content-Type", req.url === "/bundle.js" ? "text/javascript" : "text/html;charset=utf-8"); res.end(req.url === "/bundle.js" ? fs.readFileSync(path.join(dir, "bundle.js")) : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>`); });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
    for (const width of [1440, 390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } }), errors = [], external = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("request", request => { if (!request.url().startsWith("http://127.0.0.1:")) external.push(request.url()); });
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.getByRole("heading", { name: "WhatsApp automation setup", exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Save setup request", exact: true }).isDisabled(), true);
      await page.getByLabel("Meta WhatsApp Business Account ID", { exact: false }).fill("123456789012345");
      await page.getByLabel("Meta phone number ID", { exact: false }).fill("987654321098765");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Save setup request", exact: true }).click();
      await page.getByRole("status").getByText(/Setup request saved/).waitFor();
      await page.getByText("Setup requested — not connected", { exact: true }).waitFor();
      assert.equal((await page.evaluate(() => window.fixture.saves)).length, 1);
      await page.evaluate(() => { window.fixture.stale = true; });
      await page.getByRole("button", { name: "Save setup request", exact: true }).click();
      await page.getByRole("alert").getByText(/Reload the WhatsApp setup/).waitFor();
      page.once("dialog", dialog => dialog.dismiss());
      await page.getByRole("button", { name: "Withdraw request", exact: true }).click();
      assert.equal((await page.evaluate(() => window.fixture.disconnects)).length, 0);
      page.once("dialog", dialog => dialog.accept());
      await page.getByRole("button", { name: "Withdraw request", exact: true }).click();
      await page.getByRole("status").getByText(/Setup request disconnected/).waitFor();
      assert.equal(await page.getByLabel("Meta phone number ID", { exact: false }).inputValue(), "");
      assert.equal(await page.getByRole("button", { name: "Request reconnection setup", exact: true }).isDisabled(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []); assert.deepEqual(external, []);
      await page.screenshot({ path: path.join(dir, `whatsapp-readiness-${width}.png`), fullPage: true });
      await page.close();
      console.log(`WhatsApp readiness browser passed at ${width}px: authorization, pending status, stale error, confirm/cancel withdrawal, no external requests, no overflow.`);
    }
    console.log("Artifacts: " + dir);
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
});
