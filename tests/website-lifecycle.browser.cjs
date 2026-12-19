// Real lifecycle components, isolated mocked server actions. No production requests.
/* eslint @typescript-eslint/no-require-imports: "off" -- CommonJS browser fixture. */
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."), artifacts = path.resolve(root, "../exports/website-lifecycle-browser");
fs.mkdirSync(artifacts, { recursive: true });
const dir = fs.mkdtempSync(path.join(artifacts, "fixture-"));
function file(name, contents) { const target = path.join(dir, name); fs.writeFileSync(target, contents); return target; }
const loader = file("loader.cjs", `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText`);
const link = file("link.js", `import React from'react';export default function Link({children,...props}){return React.createElement('a',props,children)}`);
const router = file("router.js", `export function useRouter(){return{push:path=>{window.lastRoute=path},refresh:()=>{window.refreshes=(window.refreshes||0)+1}}}`);
const store = file("store.js", `const state={setWebsiteProfile:profile=>{window.savedProfile=profile}};export function useBusinessStore(select){return select(state)}`);
const actions = file("actions.js", `window.lifecycleCalls=[];export async function changeWebsiteLifecycleAction(input){window.lifecycleCalls.push(input);await new Promise(resolve=>setTimeout(resolve,80));if(window.failNext){window.failNext=false;return{ok:false,error:'The website changed. Refresh before trying again.'}}if(window.throwNext){window.throwNext=false;throw Error('fixture network unavailable')}return{ok:true,data:{profile:null}}}`);
const entry = file("entry.js", `import React from'react';import{createRoot}from'react-dom/client';import{WebsiteLifecycleSettings,RecentlyDeletedWebsites}from${JSON.stringify(path.join(root, "src/components/websites/lifecycle-settings.tsx"))};
const view=new URLSearchParams(location.search).get('view')||'live';
const website={siteId:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',name:'Bloom Health Medical Spa',subdomain:'bloomhealth',address:'https://bloomhealth.jktl.com.ng',customDomain:'bloomhealth.example.test',published:true,deletedAt:null,scheduledPurgeAt:null,purgedAt:null,canRestore:false,activePaidPlan:true,billingUrl:'/business/settings#website-plan'};
const deleted={...website,published:false,deletedAt:'2026-12-01T10:00:00.000Z',scheduledPurgeAt:'2026-12-31T10:00:00.000Z',canRestore:true};
const expired={...deleted,siteId:'primary',name:'A Second Business with a Long Name for Mobile Layouts',address:'https://a-very-long-retained-website-address-example.jktl.com.ng',canRestore:false};
const current=view==='deleted'?deleted:view==='expired'?expired:view==='purged'?{...expired,purgedAt:'2027-01-01T00:00:00.000Z'}:view==='unpublished'?{...website,published:false}:website;
createRoot(document.getElementById('app')).render(React.createElement('main',{className:'mx-auto max-w-5xl p-4 sm:p-8'},view==='list'?React.createElement(RecentlyDeletedWebsites,{websites:[deleted,expired]}):view==='empty'?React.createElement(RecentlyDeletedWebsites,{websites:[]}):React.createElement(WebsiteLifecycleSettings,{website:current})));`);
async function run() {
  const stylesheet = path.join(root, "src/app/globals.css");
  const { css } = await require("postcss")([require("@tailwindcss/postcss")({base:root})]).process(fs.readFileSync(stylesheet,"utf8"),{from:stylesheet});
  const server = http.createServer((req,res)=>{
    res.setHeader("Content-Type", req.url==="/bundle.js"?"text/javascript":"text/html;charset=utf-8");
    res.end(req.url==="/bundle.js"?fs.readFileSync(path.join(dir,"bundle.js")):'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  const results=[];
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox"]});
    const base="http://127.0.0.1:"+server.address().port;
    for(const width of [1440,390,320]) {
      const page=await browser.newPage({viewport:{width,height:1000}}), errors=[], unexpected=[];
      page.on("pageerror",error=>errors.push(error.message));
      page.route("**/*",route=>{if(new URL(route.request().url()).origin!==base){unexpected.push(route.request().url());route.abort()}else route.continue()});
      const noOverflow=async label=>{
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+" document overflow at "+width);
        const dialog=page.locator("dialog[open]");
        if(await dialog.count()) assert.ok(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth),label+" dialog overflow at "+width);
      };
      const noCalls=async()=>assert.equal(await page.evaluate(()=>window.lifecycleCalls.length),0,"Dialog must not mutate without confirmation");
      await page.goto(base);
      await page.getByRole("heading",{name:"Danger Zone",exact:true}).waitFor();
      await page.getByRole("link",{name:"Manage subscription and billing"}).waitFor();
      await page.getByText("Connected custom domain:",{exact:false}).waitFor();
      await noOverflow("Settings");
      await page.screenshot({path:path.join(dir,`settings-${width}.png`),fullPage:true});

      await page.getByRole("button",{name:"Unpublish website",exact:true}).click();
      const dialog=page.getByRole("dialog");
      await dialog.getByRole("heading",{name:"Unpublish Bloom Health Medical Spa?",exact:true}).waitFor();
      await noCalls();
      await noOverflow("Unpublish");
      await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
      await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
      await noCalls();

      await page.getByRole("button",{name:"Delete website",exact:true}).click();
      const confirm=dialog.getByRole("button",{name:"Delete website",exact:true});
      assert.ok(await confirm.isDisabled(),"Delete requires typed name");
      await dialog.getByRole("textbox").fill("Wrong website");
      assert.ok(await confirm.isDisabled(),"Wrong name cannot delete");
      await noCalls();
      await dialog.getByRole("textbox").fill("Bloom Health Medical Spa");
      assert.ok(await confirm.isEnabled(),"Exact name should enable deliberate deletion");
      await noOverflow("Delete confirmation");
      await page.screenshot({path:path.join(dir,`delete-confirmation-${width}.png`),fullPage:true});
      await page.keyboard.press("Escape");
      await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
      await noCalls();

      await page.getByRole("button",{name:"Delete website",exact:true}).click();
      assert.equal(await dialog.getByRole("textbox").inputValue(),"","Reopening resets stale confirmation");
      await dialog.getByRole("textbox").fill("Bloom Health Medical Spa");
      await page.evaluate(()=>window.failNext=true);
      await confirm.click();
      await dialog.getByRole("alert").filter({hasText:"The website changed"}).waitFor();
      assert.equal(await page.evaluate(()=>window.lastRoute),undefined,"Rejected mutation must not redirect");
      assert.ok(await confirm.isEnabled(),"Server error permits retry");
      await confirm.click();
      await page.waitForFunction(()=>window.lastRoute==="/business/website/deleted"&&window.refreshes===1);
      assert.deepEqual(await page.evaluate(()=>window.lifecycleCalls.map(call=>[call.siteId,call.operation,call.confirmation])),[
        ["bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","delete","Bloom Health Medical Spa"],
        ["bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","delete","Bloom Health Medical Spa"],
      ]);

      await page.goto(base);
      await page.getByRole("button",{name:"Unpublish website",exact:true}).click();
      await dialog.getByRole("button",{name:"Unpublish website",exact:true}).click();
      await page.waitForFunction(()=>window.lastRoute==="/business/website"&&window.refreshes===1);
      assert.equal(await page.evaluate(()=>window.lifecycleCalls[0].operation),"unpublish");

      await page.goto(base+"/?view=unpublished");
      assert.ok(await page.getByRole("button",{name:"Already unpublished",exact:true}).isDisabled());
      await page.goto(base+"/?view=deleted");
      await page.getByRole("heading",{name:"Recently deleted",exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Delete website",exact:true}).count(),0,"Deleted site should not offer destructive actions");
      await page.evaluate(()=>window.throwNext=true);
      await page.getByRole("button",{name:"Restore website",exact:true}).click();
      await page.getByRole("alert").filter({hasText:"Could not reach the server"}).waitFor();
      await page.getByRole("button",{name:"Restore website",exact:true}).click();
      await page.waitForFunction(()=>window.lastRoute==="/business/website"&&window.refreshes===1);
      assert.equal(await page.evaluate(()=>window.lifecycleCalls[1].operation),"restore");
      await noOverflow("Restore");

      await page.goto(base+"/?view=expired");
      await page.getByText("The recovery period has ended.",{exact:false}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Restore website",exact:true}).count(),0,"Expired site must not promise restore");
      await page.goto(base+"/?view=purged");
      await page.getByRole("heading",{name:"Website content permanently removed",exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Restore website",exact:true}).count(),0);

      await page.goto(base+"/?view=list");
      await page.getByRole("heading",{name:"Recently Deleted",exact:true}).waitFor();
      assert.equal(await page.locator("article").count(),2);
      assert.equal(await page.getByRole("link",{name:"Review and restore",exact:true}).getAttribute("href"),"/business/website/settings?site=bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
      assert.equal(await page.getByRole("link",{name:"View details",exact:true}).getAttribute("href"),"/business/website/settings?site=primary");
      await noOverflow("Recently Deleted");
      await page.screenshot({path:path.join(dir,`recently-deleted-${width}.png`),fullPage:true});
      await page.goto(base+"/?view=empty");
      await page.getByText("You have no recently deleted websites.",{exact:true}).waitFor();
      assert.deepEqual(errors,[],"Browser errors");
      assert.deepEqual(unexpected,[],"No external requests allowed");
      const result={width,dialogs:"cancel, Escape, typed confirmation, rejected write, retry and final navigation passed",unpublish:"passed",restore:"network error and retry passed",deletedList:"links, empty state and expired/purged actions passed",overflow:false,browserErrors:errors,externalRequests:unexpected};
      results.push(result);console.log(JSON.stringify(result));await page.close();
    }
    fs.writeFileSync(path.join(dir,"results.json"),JSON.stringify({passed:true,results},null,2));
    console.log("Screenshots:",dir);
  } finally {if(browser)await browser.close();server.close();}
}
require("next/dist/compiled/webpack/webpack").webpack({mode:"development",entry,output:{path:dir,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,exclude:/node_modules/,use:loader}]},resolve:{extensions:[".tsx",".ts",".js",".json"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{"next/link":link,"next/navigation":router,"@/lib/store":store,"@/lib/actions/website-lifecycle-actions":actions,"@":path.join(root,"src")}},devtool:false},(error,stats)=>{
  if(error||stats.hasErrors()){console.error(error||stats.toString({all:false,errors:true}));process.exitCode=1;return;}
  run().catch(error=>{console.error(error);process.exitCode=1;});
});
