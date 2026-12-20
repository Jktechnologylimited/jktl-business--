/** Real feedback controls and dashboard entry points with isolated server actions. */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const repo = fileURLToPath(new URL("..", import.meta.url));
const dir = "/tmp/jktl-customer-feedback-ui";
mkdirSync(dir, { recursive: true });
const write = (name, value) => writeFileSync(path.join(dir, name), value);
write("loader.cjs", `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;};`);
write("style.cjs", `module.exports=function(){};module.exports.pitch=function(remaining){return 'const m=require('+JSON.stringify('!!'+remaining)+');const css=m.default||m;const el=document.createElement("style");el.textContent=css.toString();document.head.appendChild(el);module.exports=css.locals||{};';};`);
write("store.ts", "export const useBusinessStore=(selector)=>selector({mode:new URLSearchParams(location.search).get('mode')||'live',data:{profile:{displayName:'Fixture Business'},user:{name:'Fixture Owner'}}});");
write("capabilities.ts", "export const useProductCapabilities=()=>({aiAssistant:false});");
write("assistant.tsx", "export default function Assistant(){return null;}");
write("link.tsx", "import React from 'react';export default function Link({href,prefetch,children,...props}){return <a href={href} {...props}>{children}</a>;}");
write("navigation.ts", "export function usePathname(){return new URLSearchParams(location.search).get('path')||'/business/feedback'};export function useRouter(){return{push(){},replace(){}}};export function useSearchParams(){return new URLSearchParams(location.search)}");
write("actions.ts", `
const state=()=>window.feedbackFixture;
export async function reviewHomeAction(){state().reads++;return {eligible:state().promptDue,submissionDue:state().submissionDue,nextSubmissionAt:state().submissionDue?null:new Date(Date.now()+90*86400000).toISOString(),milestone:'website',reviews:structuredClone(state().reviews)};}
export async function reviewPromptAction(dismiss=false){if(dismiss){state().dismissals++;state().promptDue=false;return{ok:true,claimed:false};}state().prompts++;const claimed=state().promptDue&&state().submissionDue;state().promptDue=false;return{ok:true,claimed};}
export async function submitBusinessReviewAction(input){state().submissions.push(input);if(state().defer)await new Promise(resolve=>{state().release=()=>{state().defer=false;resolve()}});state().submissionDue=false;state().reviews.unshift({id:crypto.randomUUID(),rating:input.rating,quote:input.quote,display_name:input.displayName,category:input.category||null,public_consent:input.publicConsent,status:'PENDING',improvement_status:'NEW',created_at:new Date().toISOString()});return{ok:true};}
export async function withdrawBusinessReviewAction(id){state().withdrawals++;const row=state().reviews.find(row=>row.id===id);row.public_consent=false;row.status='WITHDRAWN';return{ok:true};}
`);
write("entry.tsx", `
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{FeedbackForm}from'@/components/support/feedback-form';import{HelpMenu}from'@/components/support/help-menu';import{SupportDock}from'@/components/support/support-dock';import{notifyWebsitePublishedForFeedback}from'@/lib/reviews/prompt';
function reset(){window.feedbackFixture={reviews:[],submissions:[],reads:0,prompts:0,dismissals:0,withdrawals:0,promptDue:true,submissionDue:true,defer:false};}reset();
function App(){const[key,setKey]=useState(0);return <main style={{maxWidth:950,margin:'auto',padding:16}}><div className="mb-6 flex flex-wrap gap-3"><button onClick={()=>{reset();setKey(key+1)}}>Reset feedback fixture</button><button onClick={()=>notifyWebsitePublishedForFeedback()}>Successful live publish fixture</button><HelpMenu/></div><FeedbackForm key={'form'+key} headingLevel={1}/><SupportDock key={'dock'+key}/></main>;}createRoot(document.getElementById('root')).render(<App/>);
`);
const webpack = require("next/dist/compiled/webpack/webpack").webpack;
const compiler = webpack({
  mode: "production", target: "web", entry: path.join(dir, "entry.tsx"),
  output: { path: dir, filename: "app.js" },
  resolve: { extensions: [".tsx", ".ts", ".jsx", ".js"], modules: [path.join(repo, "node_modules"), "node_modules"], alias: {
    "@/lib/actions/review-actions$": path.join(dir, "actions.ts"),
    "@/lib/store$": path.join(dir, "store.ts"),
    "@/components/features/product-capabilities$": path.join(dir, "capabilities.ts"),
    "next/navigation$": path.join(dir, "navigation.ts"), "next/link$": path.join(dir, "link.tsx"),
    "@": path.join(repo, "src"), react: path.dirname(require.resolve("react/package.json")), "react-dom": path.dirname(require.resolve("react-dom/package.json")),
  } },
  module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: path.join(dir, "loader.cjs") }, { test: /\.css$/, use: [path.join(dir, "style.cjs"), { loader: require.resolve("next/dist/build/webpack/loaders/css-loader/src/index.js"), options: { url: false, postcss: async () => ({ postcss: require("postcss") }), esModule: false, modules: { getLocalIdent: require("next/dist/build/webpack/config/blocks/css/loaders/getCssModuleLocalIdent").getCssModuleLocalIdent } } }] }] },
  plugins: [
    { apply(compiler) { compiler.hooks.compilation.tap("FeedbackFixtureCss", compilation => { webpack.NormalModule.getCompilationHooks(compilation).loader.tap("FeedbackFixtureCss", context => { context.currentTraceSpan = require("next/dist/trace").trace("feedback-fixture"); }); }); } },
    new webpack.NormalModuleReplacementPlugin(/ask-ai-chat/, resource => { resource.request = path.join(dir, "assistant.tsx"); }),
    new webpack.DefinePlugin({ "process.env.NODE_ENV": JSON.stringify("production") }),
  ], optimization: { minimize: false }, devtool: false,
});
await new Promise((resolve, reject) => compiler.run((error, stats) => {
  if (error) return reject(error);
  if (stats.hasErrors()) return reject(Error(stats.toString({ all: false, errors: true })));
  const modules = stats.toJson({ all: false, modules: true }).modules || [];
  if (modules.some(module => /src\/lib\/(?:support\/service|db\/|deepseek)/.test(module.name || ""))) return reject(Error("Server infrastructure leaked into browser fixture"));
  compiler.close(error => error ? reject(error) : resolve());
}));
let css = "";
for (const folder of [".next/static/css", ".next/static/chunks"]) {
  try { for (const file of readdirSync(path.join(repo, folder))) if (file.endsWith(".css")) css += readFileSync(path.join(repo, folder, file), "utf8"); } catch {}
}
assert.ok(css, "Run a production build before the browser test to generate application CSS");
write("styles.css", css);
write("index.html", '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const file = path.resolve(dir, pathname === "/" ? "index.html" : pathname.slice(1));
  if (!file.startsWith(dir + path.sep)) { response.writeHead(404).end(); return; }
  try { response.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html"); response.end(readFileSync(file)); }
  catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const { chromium } = require("playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  for (const width of [1440, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.getByText("How has your experience with JKTL Business been?", { exact: true }).waitFor();
    assert.equal((await page.evaluate(() => window.feedbackFixture)).prompts, 0, "Opening feedback does not claim an unsolicited invitation");
    const radios = page.getByRole("radio");
    assert.equal(await radios.count(), 5);
    for (let index = 0; index < 5; index++) assert.ok(await radios.nth(index).isVisible());
    await radios.first().focus();
    await page.keyboard.press("Space");
    assert.equal(await radios.first().isChecked(), true, "A one-star rating is keyboard accessible");
    const category = page.getByRole("combobox");
    assert.equal(await category.locator("option").count(), 9, "Eight optional feedback categories");
    await category.selectOption("WEBSITE_BUILDER");
    const quote = "The website setup was confusing and I would appreciate clearer guidance.";
    await page.getByLabel(/^What do you like, and what could we improve\?/).fill(quote);
    const displayName = page.getByLabel("Your name", { exact: true });
    await displayName.fill("Fixture Owner");
    const consent = page.getByRole("checkbox");
    assert.equal(await consent.isChecked(), false, "Feedback is private by default");
    await page.evaluate(() => { window.feedbackFixture.defer = true; });
    const submit = page.getByRole("button", { name: "Submit Feedback", exact: true });
    await submit.click();
    assert.equal(await page.getByRole("button", { name: "Saving…", exact: true }).isDisabled(), true);
    assert.equal(await page.evaluate(() => window.feedbackFixture.submissions.length), 1);
    await page.evaluate(() => window.feedbackFixture.release());
    await page.getByText(quote, { exact: true }).waitFor();
    const negative = await page.evaluate(() => window.feedbackFixture.submissions[0]);
    assert.equal(negative.rating, 1); assert.equal(negative.publicConsent, false); assert.equal(negative.category, "WEBSITE_BUILDER");
    assert.ok(await page.getByText(/90 days/).count(), "The cooldown remains explained alongside history");
    await page.getByRole("button", { name: "Help & support", exact: true }).click();
    const help = page.getByRole("dialog", { name: "Help & support", exact: true });
    assert.equal(await help.getByRole("link", { name: /Rate JKTL Business|Share Feedback/i }).getAttribute("href"), "/business/feedback");
    await help.getByRole("button", { name: "Close help", exact: true }).click();
    await page.getByRole("button", { name: "Reset feedback fixture", exact: true }).click();
    await page.getByRole("button", { name: "Successful live publish fixture", exact: true }).click();
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
    assert.equal(await page.evaluate(() => window.feedbackFixture.prompts), 1);
    assert.equal(await page.evaluate(() => window.feedbackFixture.dismissals), 1);
    await page.getByRole("button", { name: "Successful live publish fixture", exact: true }).click();
    await page.waitForFunction(() => window.feedbackFixture.prompts === 2);
    assert.equal(await page.getByRole("button", { name: "Dismiss", exact: true }).count(), 0, "An invitation cannot return during its cooldown");
    const idleReads = await page.evaluate(() => window.feedbackFixture.reads);
    await page.clock.install();
    await page.clock.runFor(180000);
    assert.equal(await page.evaluate(() => window.feedbackFixture.reads), idleReads, "Feedback does not poll while the dashboard is idle");
    await page.getByRole("radio").last().focus();
    await page.keyboard.press("Space");
    await page.getByRole("combobox").selectOption("DOMAINS");
    const positiveQuote = "Our domain setup was explained clearly and the website publishing worked well.";
    await page.getByLabel(/^What do you like, and what could we improve\?/).fill(positiveQuote);
    await displayName.fill("Fixture Owner");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Submit Feedback", exact: true }).click();
    await page.getByText(positiveQuote, { exact: true }).waitFor();
    const positive = await page.evaluate(() => window.feedbackFixture.submissions[0]);
    assert.equal(positive.rating, 5); assert.equal(positive.publicConsent, true);
    assert.equal(await page.evaluate(() => window.feedbackFixture.reviews[0].status), "PENDING");
    await page.getByRole("button", { name: /Withdraw public/i }).click();
    await page.waitForFunction(() => window.feedbackFixture.withdrawals === 1);
    assert.equal(await page.evaluate(() => window.feedbackFixture.reviews[0].quote), positiveQuote);
    assert.equal(await page.evaluate(() => window.feedbackFixture.reviews[0].public_consent), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `/tmp/jktl-customer-feedback-${width}.png`, fullPage: true });
    await page.close();
    console.log(`Passed feedback ${width}px accessible one/five-star ratings, private default, categories, duplicate guard, history and withdrawal.`);
  }
  for (const pathname of ["/business/payments", "/business/plans", "/business/invoices", "/business/renewals"]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/?path=${encodeURIComponent(pathname)}`);
    await page.getByRole("button", { name: "Successful live publish fixture", exact: true }).click();
    assert.equal(await page.evaluate(() => window.feedbackFixture.prompts), 0, "Sensitive payment flows never claim a feedback invitation");
    assert.equal(await page.getByRole("button", { name: "Dismiss", exact: true }).count(), 0);
    await page.close();
  }
  const demo = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await demo.goto(`http://127.0.0.1:${server.address().port}/?mode=demo`);
  await demo.getByRole("button", { name: "Successful live publish fixture", exact: true }).click();
  assert.equal(await demo.evaluate(() => window.feedbackFixture.prompts), 0);
  assert.equal(await demo.evaluate(() => window.feedbackFixture.reads), 0);
  await demo.close();
  console.log("Passed invitation dismissal/cooldown, no polling, demo isolation and four protected payment routes; all server actions were fixtures.");
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
