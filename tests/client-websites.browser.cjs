// Actual React screens and template renderer; database, auth and email actions
// are explicit test fixtures. No live accounts, emails or websites are created.
/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS browser harness uses the existing test runner convention. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jktl-client-websites-ui-"));
const file = (name, source) => {
  const location = path.join(dir, name);
  fs.writeFileSync(location, source);
  return location;
};
const loader = file(
  "typescript.cjs",
  `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;`,
);
const styles = file(
  "styles.cjs",
  `module.exports=source=>source.replace('export default ___CSS_LOADER_EXPORT___;', 'const style=document.createElement("style");style.textContent=___CSS_LOADER_EXPORT___.toString();document.head.appendChild(style);export default ___CSS_LOADER_EXPORT___.locals;');`,
);
const cssLoader = file(
  "css.cjs",
  `const loader=require(${JSON.stringify(require.resolve("next/dist/build/webpack/loaders/css-loader/src"))}).default;module.exports=function(source){const options=this.getOptions(),context=Object.create(this);Object.defineProperties(context,{currentTraceSpan:{value:{traceChild:()=>({traceAsyncFn:fn=>fn(),setAttribute(){}})}},getOptions:{value:()=>({...options,postcss:async()=>({postcss:require(${JSON.stringify(require.resolve("postcss"))})})})}});return loader.call(context,source)};`,
);
const router = file(
  "router.js",
  `const update=()=>window.dispatchEvent(new Event('fixture-change'));export function useRouter(){return{push:href=>{window.lastRoute=href;history.pushState(null,'',href);update()},refresh:update}};`,
);
const link = file(
  "link.js",
  `import React from'react';import{useRouter}from'./router.js';export default function Link({children,prefetch,...props}){const router=useRouter();return React.createElement('a',{...props,onClick:event=>{if(!props.href.startsWith('/'))return;event.preventDefault();router.push(props.href)}},children)}`,
);
const store = file(
  "store.js",
  `export const useBusinessStore={getState:()=>({resumeServerSession:async()=>{window.sessionResumed=true;return{ok:true}},logout:async()=>{window.loggedOut=true}})};`,
);
const actions = file(
  "actions.js",
  `
import{templateDraft}from ${JSON.stringify(path.join(root, "src/lib/website-templates.ts"))};
export const draftId='10000000-0000-4000-8000-000000000001',siteId='10000000-0000-4000-8000-000000000002',token='a'.repeat(64),organizationId='10000000-0000-4000-8000-000000000003';
export async function uploadClientLogoAction(data){window.logoUploads=(window.logoUploads||0)+1;window.logoFilename=data.get('file').name;if(window.logoFail)return{ok:false,error:'Logo upload could not be completed. Please try again.'};if(window.holdLogoUpload)return new Promise(resolve=>{window.finishLogoUpload=()=>{window.holdLogoUpload=false;resolve({ok:true,url:'https://logos.example.test/client-logo.png'})}});return{ok:true,url:'https://logos.example.test/client-logo.png'};}
const fixtureKey=()=> 'client-preview-fixture:'+location.pathname+location.search;
function persist(){if(new URLSearchParams(location.search).has('persist'))sessionStorage.setItem(fixtureKey(),JSON.stringify(window.fixture));}
function previewInfo(){const p=window.fixture.preview,handedOver=draft().state==='CLAIMED';const status=handedOver?'revoked':p.revokedAt?'revoked':!p.exists?'not_created':p.expiresAt&&Date.parse(p.expiresAt)<=Date.now()?'expired':'active';return{status,expiration:p.expiration||'never',expiresAt:p.expiresAt,url:p.url,canReactivate:p.exists&&!handedOver&&['expired','revoked'].includes(status),handedOver,createdAt:p.createdAt,updatedAt:p.updatedAt,lastAccessedAt:p.lastAccessedAt};}
function previewResult(){const preview=previewInfo();draft().preview_active=preview.status==='active';draft().preview_expires_at=preview.expiresAt;draft().preview_status=preview.status;persist();return{ok:true,preview,url:preview.url};}
function expiration(settings={expiration:'never'}){window.lastPreviewSettings=settings;window.fixture.preview.expiration=settings.expiration;if(settings.expiration==='never')return null;if(settings.expiration==='custom')return settings.expiresAt;return new Date(Date.now()+Number(settings.expiration.slice(0,-1))*86400000).toISOString();}
export function reset(){const fixtureParams=new URLSearchParams(location.search),templateId=fixtureParams.get('template')||'law-firm';window.previewCalls=[];window.previewGets=0;const saved=fixtureParams.has('persist')&&sessionStorage.getItem(fixtureKey());if(saved){window.fixture=JSON.parse(saved);return;}window.fixture={draft:{id:draftId,business_name:'Cedar Health Clinic',owner_name:'Client Owner',owner_email:'client@example.test',phone:'',business_type:'general',preferred_subdomain:'cedar-health',template_id:templateId,document:templateDraft(templateId,'Cedar Health Clinic'),revision:0,state:'DRAFT',invite_delivery:'NOT_SENT',preview_active:false,preview_expires_at:null,invite_expires_at:null,organization_id:null,site_id:null},delivery:'ACCEPTED',preview:{exists:false,url:null,expiresAt:null,revokedAt:null,createdAt:null,updatedAt:null,lastAccessedAt:null,rotations:0}};if(fixtureParams.has('legacy'))delete window.fixture.draft.document.medicalLayoutVersion;const state=fixtureParams.get('previewcase');if(['expired','revoked','legacy','claimed'].includes(state)){Object.assign(window.fixture.preview,{exists:true,url:state==='legacy'?null:location.origin+'/website-preview/'+token,createdAt:new Date(Date.now()-86400000).toISOString(),updatedAt:new Date().toISOString(),expiresAt:state==='expired'?new Date(Date.now()-3600000).toISOString():null,revokedAt:state==='revoked'?new Date().toISOString():null});if(state==='claimed')Object.assign(window.fixture.draft,{state:'CLAIMED',organization_id:organizationId,site_id:siteId});previewResult();}}
const draft=()=>window.fixture.draft;
export async function createClientWebsiteAction(input){window.createdInput=input;Object.assign(draft(),{business_name:input.businessName,owner_name:input.ownerName,owner_email:input.email,preferred_subdomain:input.subdomain,template_id:input.templateId,phone:input.phone,business_type:input.businessType,document:templateDraft(input.templateId,input.businessName,{logoUrl:input.logoUrl,email:input.businessEmail,phone:input.phone,address:input.address,city:input.city,state:input.state})});return{ok:true,id:draftId};}
export async function saveClientWebsiteAction(id,revision,input,document){assertDraft(id,revision);Object.assign(draft(),{document,business_name:input.businessName,phone:input.phone,revision:revision+1});window.savedDocument=document;persist();return{ok:true};}
function assertDraft(id,revision){if(id!==draft().id||revision!==draft().revision)throw Error('Fixture version conflict');}
export async function getClientPreviewAction(){window.previewGets++;return previewResult();}
export async function createClientPreviewAction(id,settings={expiration:'never'}){window.previewCalls.push({action:'create',settings});if(draft().state==='CLAIMED')return{ok:false,error:'Website draft has been handed over.'};if(window.fixture.preview.exists)return previewResult();Object.assign(window.fixture.preview,{exists:true,url:location.origin+'/website-preview/'+token,expiresAt:expiration(settings),revokedAt:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});return previewResult();}
export async function revokeClientPreviewAction(){window.previewCalls.push({action:'revoke'});window.fixture.preview.revokedAt=new Date().toISOString();window.fixture.preview.updatedAt=new Date().toISOString();return previewResult();}
export async function updateClientPreviewExpirationAction(id,settings){window.previewCalls.push({action:'expiration',settings});if(previewInfo().status!=='active')return{ok:false,error:'Use Reactivate preview to restore access explicitly.'};window.fixture.preview.expiresAt=expiration(settings);window.fixture.preview.updatedAt=new Date().toISOString();return previewResult();}
export async function reactivateClientPreviewAction(id,settings){window.previewCalls.push({action:'reactivate',settings});if(!previewInfo().canReactivate)return{ok:false,error:'This preview cannot be reactivated.'};Object.assign(window.fixture.preview,{revokedAt:null,expiresAt:expiration(settings),updatedAt:new Date().toISOString()});return previewResult();}
export async function regenerateClientPreviewAction(id,settings){window.previewCalls.push({action:'regenerate',settings});if(draft().state==='CLAIMED')return{ok:false,error:'Website draft has been handed over.'};const replacement=(++window.fixture.preview.rotations+10).toString(16).repeat(64);Object.assign(window.fixture.preview,{exists:true,url:location.origin+'/website-preview/'+replacement,revokedAt:null,expiresAt:expiration(settings),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});return previewResult();}
export async function inviteClientWebsiteOwnerAction(id,revision){assertDraft(id,revision);const delivery=window.fixture.delivery;Object.assign(draft(),{state:delivery==='FAILED'?'DRAFT':'INVITED',invite_delivery:delivery,revision:revision+1,invite_expires_at:'2026-12-08T13:00:00.000Z'});return delivery==='FAILED'?{ok:false,error:'Email delivery failed. Check email settings and send the invitation again.'}:delivery==='UNKNOWN'?{ok:false,error:'Invitation delivery could not be confirmed. The client may have received it.'}:{ok:true};}
export async function checkClientWebsitePaymentAction(){window.paymentCheckCalls=(window.paymentCheckCalls||0)+1;return{ok:true};}
export async function revokeClientWebsiteInvitationAction(){Object.assign(draft(),{state:'DRAFT',invite_delivery:'NOT_SENT',revision:draft().revision+1});return{ok:true};}
export async function checkInvitedWebsiteAddressAction(token,slug){return{ok:true,available:slug!=='taken',suggestions:slug==='taken'?['cedar-health-online']:[],error:''};}
export async function acceptClientWebsiteAction(token,input){window.acceptedInput=input;return{ok:true,href:'/business/website/template?site='+siteId,sessionReady:true};}
`,
);
const entry = file(
  "entry.tsx",
  `
import React,{useState,useEffect}from'react';import{createRoot}from'react-dom/client';
import{ClientWebsiteStudio}from ${JSON.stringify(path.join(root, "src/components/client-websites/studio.tsx"))};
import{ClientWebsiteProgress}from ${JSON.stringify(path.join(root, "src/components/client-websites/progress.tsx"))};
import{websiteProgress}from ${JSON.stringify(path.join(root, "src/lib/client-websites/model.ts"))};
import{SharedWebsitePreview}from ${JSON.stringify(path.join(root, "src/components/client-websites/shared-preview.tsx"))};
import{ClientWebsiteInvitation}from ${JSON.stringify(path.join(root, "src/components/client-websites/invitation.tsx"))};
import{reset,token,organizationId}from'./actions.js';reset();
function Screen(){const[version,render]=useState(0);useEffect(()=>{const listener=()=>render(x=>x+1);window.addEventListener('fixture-change',listener);return()=>window.removeEventListener('fixture-change',listener)},[]);const params=new URLSearchParams(location.search),mode=params.get('view'),draft=window.fixture.draft,account=params.get('account');
if(location.pathname.startsWith('/business/website/template'))return <h1>Website editor fixture</h1>;
if(mode==='preview'||location.pathname.startsWith('/website-preview/'))return <SharedWebsitePreview name={draft.business_name} templateId={draft.template_id} document={draft.document} reviews={params.has('noReviews')?[]:[{id:'fixture-review',quote:'Fixture feedback only: the setup was easy to follow.',display_name:'Fixture Reviewer',company:'Fixture Business',rating:5,milestone:'website'}]}/>;
if(mode==='invitation')return <main className="mx-auto max-w-2xl px-5 py-10"><ClientWebsiteInvitation token={token} name={draft.business_name} email={draft.owner_email} subdomain="cedar-health" accountExists={Boolean(account)} expiresAt="2026-12-08T13:00:00.000Z" account={account==='owner'?{email:draft.owner_email,currentOrganization:organizationId,organizations:[{id:organizationId,name:'Existing business'}]}:account==='wrong'?{email:'other@example.test',currentOrganization:organizationId,organizations:[]}:null}/></main>;
const counts={total:params.has('new')?0:1,draft:0,preview:0,invited:0,handed_over:0,published:0,attention:0};if(!params.has('new'))counts[websiteProgress(draft)]=1;
return <main className="mx-auto max-w-6xl px-4 py-6"><h1 className="mb-5 text-2xl font-semibold">Client websites</h1><ClientWebsiteProgress counts={counts}/><ClientWebsiteStudio key={params.has('new')?'new':'edit'} drafts={params.has('new')?[]:[draft]} draft={params.has('new')?null:draft} create={params.has('new')} payment={params.has('payment')?{lead_id: draft.id, public_id: draft.id,status:"paid",activation_state:"awaiting_acceptance",amount_kobo:15000000,risk_hold:false}:null}/></main>;}
createRoot(document.getElementById('app')).render(<Screen/>);`,
);

require("next/dist/compiled/webpack/webpack").webpack(
  {
    mode: "development",
    entry,
    output: { path: dir, filename: "bundle.js" },
    module: {
      rules: [
        { test: /\.(tsx?|jsx)$/, exclude: /node_modules/, use: loader },
        {
          test: /\.module\.css$/,
          use: [
            styles,
            {
              loader: cssLoader,
              options: {
                esModule: true,
                url: false,
                import: false,
                modules: {
                  getLocalIdent: (context, _template, name) =>
                    "fixture_" +
                    path.basename(context.resourcePath).replace(/\W/g, "_") +
                    "_" +
                    name,
                  namedExport: false,
                },
              },
            },
          ],
        },
      ],
    },
    resolve: {
      extensions: [".tsx", ".ts", ".js", ".json"],
      modules: [path.join(root, "node_modules"), "node_modules"],
      alias: {
        "next/link": link,
        "next/navigation": router,
        "@/lib/store": store,
        "@/lib/actions/client-website-actions": actions,
        "@/lib/actions/client-logo-actions": actions,
        "@": path.join(root, "src"),
      },
    },
    devtool: false,
  },
  async (error, stats) => {
    if (error || stats.hasErrors()) {
      console.error(error || stats.toString({ all: false, errors: true }));
      process.exitCode = 1;
      return;
    }
    // Current source utilities are checked without invoking Next prebuild or
    // depending on another task's changing .next production output.
    const stylesheet = path.join(root, "src/app/globals.css");
    const { css } = await require("postcss")([
      require("@tailwindcss/postcss")({ base: root }),
    ]).process(fs.readFileSync(stylesheet, "utf8"), { from: stylesheet });
    const html =
      '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
      css +
      '</style><style>body{font-family:"Arial",sans-serif}</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>';
    const server = http.createServer((req, res) => {
      const requestPath = new URL(req.url, "http://fixture.local").pathname;
      if (
        /^\/[\w-]+(?:\.bundle)?\.js$/.test(requestPath) &&
        fs.existsSync(path.join(dir, path.basename(requestPath)))
      ) {
        res.setHeader("Content-Type", "text/javascript");
        res.end(fs.readFileSync(path.join(dir, path.basename(requestPath))));
        return;
      }
      if (requestPath.startsWith("/template-photos/")) {
        const photo = path.resolve(root, "public", "." + requestPath);
        if (
          photo.startsWith(path.join(root, "public") + path.sep) &&
          fs.existsSync(photo)
        ) {
          res.setHeader("Content-Type", "image/jpeg");
          res.end(fs.readFileSync(photo));
          return;
        }
      }
      if (/\.(png|jpe?g|woff2?|ttf)$/.test(requestPath)) {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end(html);
    });
    server.listen(0, "127.0.0.1", async () => {
      let browser;
      try {
        browser = await chromium.launch({
          executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
          args: ["--no-sandbox"],
        });
        const base = "http://127.0.0.1:" + server.address().port;
        const logoBytes=await require("sharp")({create:{width:512,height:128,channels:4,background:{r:25,g:80,b:130,alpha:0.5}}}).png().toBuffer();
        for (const width of [1440, 390, 320]) {
          const page = await browser.newPage({
              viewport: { width, height: 900 },
              reducedMotion: "reduce",
            }),
            errors = [];
          page.setDefaultTimeout(12000);
          await page.addInitScript(() => {
            window.confirmations = [];
            window.confirm = (message) => {
              window.confirmations.push(message);
              return window.allowConfirmation !== false;
            };
            Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.copiedPreview = text; } } });
          });
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("dialog", (dialog) => dialog.accept());
          await page.route("**/*", route => {
            if(route.request().url()==='https://logos.example.test/client-logo.png')return route.fulfill({status:200,contentType:'image/png',body:logoBytes});
            const caseStudy = route.request().url().match(/^https:\/\/jktl\.com\.ng\/case-studies\/(kk-ubani-and-co|nej|cecilia-learning-academy)\.png$/);
            if (caseStudy) {
              const screenshot = path.join(root, "../jktl-main/public/case-studies", caseStudy[1] + ".png");
              return route.fulfill({ status: 200, contentType: "image/png", body: fs.existsSync(screenshot) ? fs.readFileSync(screenshot) : logoBytes });
            }
            return route.request().url().startsWith(base)?route.continue():route.abort();
          });
          await page.goto(base + "/admin/client-websites?new=1");
          await page
            .getByLabel("Business name", { exact: true })
            .fill("Cedar Health Clinic");
          await page
            .getByLabel("Client owner’s name", { exact: true })
            .fill("Client Owner");
          await page
            .getByLabel("Client owner’s email", { exact: true })
            .fill("client@example.test");
          await page.getByLabel("Public business email (optional)", { exact: true }).fill("hello@cedar.example.test");
          await page.getByLabel("Public business phone (optional)", { exact: true }).fill("+2348000000000");
          await page.getByLabel("Street address (optional)", { exact: true }).fill("12 Test Road");
          await page.getByLabel("City (optional)", { exact: true }).fill("Lagos");
          await page.getByLabel("State or region (optional)", { exact: true }).fill("Lagos State");
          await page
            .getByRole("combobox", { name: /JKTL template/ })
            .selectOption("law-firm");
          await page.getByLabel('Choose logo file',{exact:true}).setInputFiles({name:'invalid.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg onload="alert(1)"></svg>')});
          await page.getByRole('alert').filter({hasText:'Choose a PNG, JPEG or WebP logo up to 3 MB.'}).waitFor();
          assert.equal(await page.evaluate(()=>window.logoUploads||0),0);
          await page.evaluate(()=>window.holdLogoUpload=true);
          await page.getByLabel('Choose logo file',{exact:true}).setInputFiles({name:'client-logo.png',mimeType:'image/png',buffer:logoBytes});
          await page.waitForFunction(()=>typeof window.finishLogoUpload==='function');
          const createButton=page.locator('form button:not([type])');assert.equal(await createButton.isDisabled(),true);
          await page.locator('form').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
          assert.equal(await page.evaluate(()=>window.createdInput),undefined,'An upload must finish before draft creation');
          await page.evaluate(()=>window.finishLogoUpload());
          await page.getByRole('button',{name:'Replace logo',exact:true}).waitFor();
          await page.waitForFunction(()=>{const image=document.querySelector('img[alt="Cedar Health Clinic logo"]');return image?.complete&&image.naturalWidth===512;});
          await page
            .getByRole("button", { name: "Create draft & start editing" })
            .click();
          await page
            .getByRole("heading", { name: "Cedar Health Clinic", exact: true })
            .waitFor();
          assert.equal(
            await page.evaluate(() => window.createdInput.templateId),
            "law-firm",
          );
          await page.frameLocator("iframe").locator("h1").waitFor();
          assert.equal(await page.evaluate(()=>window.createdInput.logoUrl),'https://logos.example.test/client-logo.png');
          assert.equal(await page.evaluate(()=>window.fixture.draft.document.logoUrl),'https://logos.example.test/client-logo.png');
          assert.equal(await page.evaluate(() => window.fixture.draft.document.contactDetails.email), "hello@cedar.example.test");
          assert.equal(await page.evaluate(() => JSON.stringify(window.fixture.draft.document).includes("client@example.test")), false);
          await page
            .locator("summary")
            .filter({ hasText: "Edit website content" })
            .click();
          await page
            .getByLabel("Home headline", { exact: true })
            .fill("Personal care, prepared for you.");
          await page.getByRole("button", { name: "2. Share preview" }).click();
          assert.equal(
            await page
              .getByRole("button", { name: "Create preview link", exact: true })
              .isDisabled(),
            true,
          );
          await page
            .getByRole("button", { name: "1. Build & preview" })
            .click();
          await page
            .getByRole("button", { name: "Save draft", exact: true })
            .click();
          await page
            .getByRole("status")
            .filter({ hasText: "Website draft saved." })
            .waitFor();
          assert.equal(
            await page.evaluate(() => window.savedDocument.headline),
            "Personal care, prepared for you.",
          );
          await page
            .locator("summary")
            .filter({ hasText: "Edit website content" })
            .click();
          await page.screenshot({
            path: path.join(dir, `owner-${width}.png`),
            fullPage: false,
          });
          await page.getByRole("button", { name: "2. Share preview" }).click();
          await page
            .getByRole("button", { name: "Create preview link", exact: true })
            .click();
          await page.getByLabel("View-only preview URL").waitFor();
          assert.equal(await page.getByRole("link",{name:/Preview ready$/}).getByText("1",{exact:true}).count(),1);
          assert.match(
            await page.getByLabel("View-only preview URL").inputValue(),
            /\/website-preview\/a{64}$/,
          );
          await page
            .getByRole("button", { name: "Revoke preview link", exact: true })
            .click();
          await page
            .getByRole("status")
            .filter({ hasText: "Preview link revoked." })
            .waitFor();
          assert.match(await page.getByLabel("View-only preview URL").inputValue(), /\/website-preview\/a{64}$/);
          assert.equal(await page.getByRole("link", { name: "Open preview", exact: true }).count(), 0);
          assert.equal(await page.getByRole("button", { name: "Copy link", exact: true }).isEnabled(), true);
          await page.getByRole("button", { name: "3. Hand over" }).click();
          await page.evaluate(() => (window.fixture.delivery = "FAILED"));
          await page
            .getByRole("button", { name: "Send owner invitation", exact: true })
            .click();
          await page
            .getByRole("alert")
            .filter({ hasText: "Email delivery failed." })
            .waitFor();
          assert.equal(
            await page
              .getByRole("button", {
                name: "Send owner invitation",
                exact: true,
              })
              .isEnabled(),
            true,
          );
          await page.evaluate(() => (window.fixture.delivery = "UNKNOWN"));
          await page
            .getByRole("button", { name: "Send owner invitation", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Revoke invitation & unlock draft" })
            .waitFor();
          assert.equal(
            await page
              .getByRole("button", {
                name: "Send owner invitation",
                exact: true,
              })
              .count(),
            0,
          );
          await page
            .getByRole("button", { name: "Revoke invitation & unlock draft" })
            .click();
          await page.evaluate(() => (window.fixture.delivery = "ACCEPTED"));
          await page
            .getByRole("button", { name: "Send owner invitation", exact: true })
            .click();
          await page
            .getByText(
              "The email provider accepted the invitation for delivery.",
              { exact: false },
            )
            .waitFor();
          await page.screenshot({
            path: path.join(dir, `handover-${width}.png`),
            fullPage: true,
          });
          await page
            .getByRole("button", { name: "1. Build & preview" })
            .click();
          await page
            .locator("summary")
            .filter({ hasText: "Edit website content" })
            .click();
          assert.equal(
            await page
              .getByLabel("Home headline", { exact: true })
              .isDisabled(),
            true,
          );
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            true,
          );

          await page.goto(base + "/?view=preview");
          const proof = page.getByRole("contentinfo", { name: "Some of our client work" });
          await proof.getByRole("heading", { name: "What JKTL customers say" }).waitFor();
          assert.equal(await proof.getByRole("link").count(), 3);
          for (const link of await proof.getByRole("link").all()) {
            assert.equal(await link.getAttribute("target"), "_blank");
            assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
            assert.equal(await link.getAttribute("referrerpolicy"), "no-referrer");
          }
          assert.equal(await page.evaluate(() => Boolean(document.querySelector("iframe").compareDocumentPosition(document.querySelector("footer[aria-labelledby='jktl-demo-work']")) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
          await proof.scrollIntoViewIfNeeded();
          await page.screenshot({ path: path.join(dir, `demo-proof-${width}.png`), fullPage: false });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
          const frame = page.frameLocator("iframe");
          await frame.locator("h1").waitFor();
          assert.equal(
            await page.locator("iframe").getAttribute("sandbox"),
            "allow-same-origin",
          );
          const internal = frame.locator(
            'a[href="/template-canvas/law-firm/about"]',
          );
          const originalHeading = await frame.locator("h1").innerText();
          await internal.last().click({ force: true });
          await page.waitForFunction(
            (original) =>
              document
                .querySelector("iframe")
                .contentDocument.querySelector("h1")?.textContent !== original,
            originalHeading,
          );
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            true,
          );
          if (width >= 768) {
            await page
              .getByRole("button", {
                name: "mobile editor preview",
                exact: true,
              })
              .click();
            assert.equal(
              await page
                .getByRole("button", {
                  name: "mobile editor preview",
                  exact: true,
                })
                .getAttribute("aria-pressed"),
              "true",
            );
          }
          await page.screenshot({
            path: path.join(dir, `preview-${width}.png`),
            fullPage: false,
          });
          const before = page.url();
          await frame
            .locator('a[href*="/login"]')
            .first()
            .evaluate((link) => link.click());
          assert.equal(page.url(), before);
          const iframeUrl = await page
            .locator("iframe")
            .evaluate((frame) => frame.contentWindow.location.href);
          const blocked = await page.locator("iframe").evaluate((frame) => {
            const doc = frame.contentDocument,
              root = doc.body.firstElementChild;
            return [
              "https://example.test/pay",
              "/template-canvas/law-firm/../../login",
              "/\\\\example.test/template-canvas/law-firm",
            ].map((href) => {
              const anchor = doc.createElement("a");
              anchor.href = href;
              root.appendChild(anchor);
              const click = new frame.contentWindow.MouseEvent("click", {
                bubbles: true,
                cancelable: true,
              });
              anchor.dispatchEvent(click);
              anchor.remove();
              return click.defaultPrevented;
            });
          });
          assert.deepEqual(blocked, [true, true, true]);
          assert.equal(
            await page
              .locator("iframe")
              .evaluate((frame) => frame.contentWindow.location.href),
            iframeUrl,
          );
          const submitted = await page.locator("iframe").evaluate((frame) => {
            const doc = frame.contentDocument,
              form = doc.createElement("form");
            let reachedForm = false;
            form.addEventListener("submit", () => {
              reachedForm = true;
            });
            doc.body.firstElementChild.appendChild(form);
            const event = new frame.contentWindow.Event("submit", {
              bubbles: true,
              cancelable: true,
            });
            form.dispatchEvent(event);
            form.remove();
            return { prevented: event.defaultPrevented, reachedForm };
          });
          assert.deepEqual(submitted, { prevented: true, reachedForm: false });

          await page.goto(base + "/?view=preview&noReviews=1");
          await page.getByRole("heading", { name: "Some of our client work" }).waitFor();
          assert.equal(await page.getByRole("heading", { name: "What JKTL customers say" }).count(), 0);
          assert.equal(await page.getByRole("contentinfo", { name: "Some of our client work" }).getByRole("link").count(), 3);

          await page.goto(base + "/?view=invitation");
          await page
            .getByLabel("Choose your password", { exact: true })
            .fill("ClientPassword123!");
          await page
            .getByRole("button", { name: "Show password", exact: true })
            .first()
            .click();
          assert.equal(
            await page
              .getByLabel("Choose your password", { exact: true })
              .getAttribute("type"),
            "text",
          );
          await page
            .getByLabel("Confirm your password", { exact: true })
            .fill("ClientPassword123!");
          await page
            .getByRole("textbox", { name: "Website address", exact: true })
            .fill("taken");
          await page
            .getByRole("button", { name: "Check address", exact: true })
            .click();
          await page
            .getByRole("button", { name: "cedar-health-online", exact: true })
            .click();
          await page.getByRole("checkbox").check();
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            true,
          );
          await page.screenshot({
            path: path.join(dir, `invitation-${width}.png`),
            fullPage: true,
          });
          await page
            .getByRole("button", { name: "Create my account & accept website" })
            .click();
          await page
            .getByRole("heading", { name: "Website editor fixture" })
            .waitFor();
          assert.equal(await page.evaluate(() => window.sessionResumed), true);
          assert.equal(
            await page.evaluate(() => window.acceptedInput.subdomain),
            "cedar-health-online",
          );
          await page.goto(base + "/?view=invitation&account=signed-out");
          assert.equal(
            await page
              .getByRole("link", { name: "Sign in to accept" })
              .getAttribute("href"),
            "/login?next=website-invite&invite=" + "a".repeat(64),
          );
          assert.equal(
            await page
              .getByLabel("Choose your password", { exact: true })
              .count(),
            0,
          );
          await page.goto(base + "/?view=invitation&account=wrong");
          await page
            .getByRole("button", { name: "Use a different account" })
            .click();
          await page.waitForFunction(() => window.loggedOut === true);
          assert.equal(await page.evaluate(() => window.loggedOut), true);
          assert.match(
            await page.evaluate(() => window.lastRoute),
            /next=website-invite&invite=a{64}/,
          );
          await page.goto(base + "/?view=invitation&account=owner");
          await page
            .getByLabel("Add the website to", { exact: false })
            .selectOption("10000000-0000-4000-8000-000000000003");
          await page.getByRole("checkbox").check();
          await page
            .getByRole("button", { name: "Accept my website", exact: true })
            .click();
          await page
            .getByRole("heading", { name: "Website editor fixture" })
            .waitFor();
          assert.equal(
            await page.evaluate(() => window.acceptedInput.password),
            undefined,
          );
          assert.equal(
            await page.evaluate(() => window.acceptedInput.organizationId),
            "10000000-0000-4000-8000-000000000003",
          );
          assert.deepEqual(errors, []);
          await page.goto(base + "/admin/client-websites?payment=1");
          await page.getByRole("heading",{name:"Existing subscription payment",exact:true}).waitFor();
          await page.getByRole("button",{name:"Check existing payment",exact:true}).click();
          await page.getByRole("status").filter({hasText:"Payment check completed."}).waitFor();
          assert.equal(await page.evaluate(()=>window.paymentCheckCalls),1);
          assert.equal(await page.getByRole("link",{name:"Open existing payment",exact:true}).count(),1);
          await page.getByRole("button",{name:"Refresh progress",exact:true}).click();
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
          await page.locator('summary').filter({hasText:'Business & owner details'}).click();
          await page.getByLabel('Choose logo file',{exact:true}).setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:logoBytes});
          await page.getByRole('button',{name:'Replace logo',exact:true}).waitFor();
          await page.getByRole('button',{name:'Save draft',exact:true}).click();
          await page.getByRole('status').filter({hasText:'Website draft saved.'}).waitFor();
          assert.equal(await page.evaluate(()=>window.fixture.draft.document.logoUrl),'https://logos.example.test/client-logo.png');
          await page.getByRole('button',{name:'Remove logo',exact:true}).click();
          await page.getByRole('button',{name:'Save draft',exact:true}).click();
          await page.waitForFunction(()=>window.fixture.draft.document.logoUrl==='');
          await page.goto(base+'/admin/client-websites?new=1');await page.evaluate(()=>window.logoFail=true);
          await page.getByLabel('Choose logo file',{exact:true}).setInputFiles({name:'retry.png',mimeType:'image/png',buffer:logoBytes});
          await page.getByRole('alert').filter({hasText:'Logo upload could not be completed.'}).waitFor();
          await page.evaluate(()=>window.logoFail=false);
          await page.getByLabel('Choose logo file',{exact:true}).setInputFiles({name:'retry.png',mimeType:'image/png',buffer:logoBytes});
          await page.getByRole('button',{name:'Replace logo',exact:true}).waitFor();
          assert.equal(await page.evaluate(()=>window.logoUploads),2,'The same file can be retried after failure');
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);
          for (const templateId of ['aurelia-med-spa','verve-aesthetics','soma-skin-wellness']) {
            await page.goto(base+'/admin/client-websites?template='+templateId+'&legacy=1');
            const before=await page.evaluate(()=>structuredClone(window.fixture.draft.document));
            await page.getByRole('button',{name:'Use updated layout',exact:true}).click();
            await page.getByRole('button',{name:'Save draft',exact:true}).click();
            await page.getByRole('status').filter({hasText:'Website draft saved.'}).waitFor();
            const after=await page.evaluate(()=>structuredClone(window.fixture.draft.document));
            assert.equal(after.medicalLayoutVersion,2);
            delete after.medicalLayoutVersion;
            assert.deepEqual(after,before,'Updating a layout must preserve every saved content field.');
            assert.equal(await page.getByRole('button',{name:'Use updated layout',exact:true}).count(),0);
            assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
          }
          assert.deepEqual(errors,[]);
          // Persistent preview lifecycle uses the actual Share Preview screen.
          // Only fixture server actions run; every state transition is explicit.
          await page.goto(base + '/admin/client-websites?persist=1');
          assert.equal(await page.evaluate(() => window.previewGets), 0, 'Preview settings load only when requested');
          await page.getByRole('button', { name: '2. Share preview', exact: true }).click();
          await page.getByRole('heading', { name: 'Preview Link', exact: true }).waitFor();
          const expirationSelect = () => page.getByLabel('Expiration', { exact: true });
          await expirationSelect().waitFor();
          assert.equal(await expirationSelect().inputValue(), 'never');
          await page.getByRole('button', { name: 'Create preview link', exact: true }).click();
          await page.getByLabel('View-only preview URL', { exact: true }).waitFor();
          const permanentUrl = await page.getByLabel('View-only preview URL', { exact: true }).inputValue();
          assert.equal(await page.evaluate(() => window.fixture.preview.expiresAt), null);
          assert.equal(await page.evaluate(() => window.lastPreviewSettings.expiration), 'never');
          await page.getByRole('button', { name: 'Copy link', exact: true }).click();
          assert.equal(await page.evaluate(() => window.copiedPreview), permanentUrl);
          await page.reload();
          await page.getByRole('button', { name: '2. Share preview', exact: true }).click();
          await page.getByLabel('View-only preview URL', { exact: true }).waitFor();
          assert.equal(await page.getByLabel('View-only preview URL', { exact: true }).inputValue(), permanentUrl, 'Reloading does not rotate the link');
          assert.equal(await expirationSelect().inputValue(), 'never');
          for (const days of [7, 30, 60, 90]) {
            await expirationSelect().selectOption(days + 'd');
            await page.getByRole('button', { name: 'Save expiration', exact: true }).click();
            await page.waitForFunction(days => window.fixture.preview.expiration === days + 'd', days);
            assert.equal(await page.getByLabel('View-only preview URL', { exact: true }).inputValue(), permanentUrl);
            assert.equal(await page.evaluate(() => window.lastPreviewSettings.expiration), days + 'd');
            const remaining = await page.evaluate(() => Date.parse(window.fixture.preview.expiresAt) - Date.now());
            assert.ok(Math.abs(remaining - days * 86400000) < 15000, 'Preset expiration is persisted');
            await page.waitForFunction(() => ![...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Save expiration')?.disabled);
          }
          await expirationSelect().selectOption('custom');
          const futureDate = new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 16);
          await page.getByLabel('Custom expiration', { exact: true }).fill(futureDate);
          await page.getByRole('button', { name: 'Save expiration', exact: true }).click();
          await page.waitForFunction(() => window.fixture.preview.expiration === 'custom');
          assert.ok(await page.evaluate(() => Date.parse(window.lastPreviewSettings.expiresAt) > Date.now()));
          assert.equal(await page.getByLabel('View-only preview URL', { exact: true }).inputValue(), permanentUrl);
          await expirationSelect().selectOption('never');
          await page.getByRole('button', { name: 'Save expiration', exact: true }).click();
          await page.waitForFunction(() => window.fixture.preview.expiresAt === null);
          // Another authorized session can revoke between a render and save.
          // The failed save must refresh status rather than reopen stale access.
          await page.waitForFunction(() => ![...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Save expiration')?.disabled);
          await page.evaluate(() => { window.fixture.preview.revokedAt = new Date().toISOString(); });
          await page.getByRole('button', { name: 'Save expiration', exact: true }).click();
          await page.getByRole('button', { name: 'Reactivate preview', exact: true }).waitFor();
          assert.equal(await page.getByRole('link', { name: 'Open preview', exact: true }).count(), 0);
          await expirationSelect().selectOption('never');
          await page.getByRole('button', { name: 'Reactivate preview', exact: true }).click();
          await page.getByRole('link', { name: 'Open preview', exact: true }).waitFor();
          assert.equal(await page.getByLabel('View-only preview URL', { exact: true }).inputValue(), permanentUrl);
          await page.waitForFunction(() => ![...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Revoke preview link')?.disabled);
          await page.evaluate(() => window.allowConfirmation = false);
          const beforeRevoke = await page.evaluate(() => window.previewCalls.filter(call => call.action === 'revoke').length);
          await page.getByRole('button', { name: 'Revoke preview link', exact: true }).click();
          assert.equal(await page.evaluate(() => window.previewCalls.filter(call => call.action === 'revoke').length), beforeRevoke, 'Cancellation does not revoke access');
          await page.evaluate(() => window.allowConfirmation = true);
          await page.getByRole('button', { name: 'Revoke preview link', exact: true }).click();
          await page.getByRole('button', { name: 'Reactivate preview', exact: true }).waitFor();
          assert.equal(await page.getByRole('link', { name: 'Open preview', exact: true }).count(), 0);
          assert.equal(await page.getByLabel('View-only preview URL', { exact: true }).inputValue(), permanentUrl);
          await expirationSelect().selectOption('never');
          await page.getByRole('button', { name: 'Reactivate preview', exact: true }).click();
          await page.getByRole('link', { name: 'Open preview', exact: true }).waitFor();
          assert.equal(await page.getByLabel('View-only preview URL', { exact: true }).inputValue(), permanentUrl, 'Explicit reactivation preserves the URL');
          await page.getByRole('button', { name: 'Regenerate preview link', exact: true }).click();
          await page.waitForFunction(url => window.fixture.preview.url !== url, permanentUrl);
          assert.notEqual(await page.getByLabel('View-only preview URL', { exact: true }).inputValue(), permanentUrl);
          assert.equal(await page.evaluate(() => window.previewCalls.filter(call => call.action === 'regenerate').length), 1);
          assert.equal(await page.evaluate(() => window.fixture.draft.state), 'DRAFT', 'Preview activity does not advance website approval or handover');
          await page.screenshot({ path: path.join(dir, `persistent-preview-${width}.png`), fullPage: false });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
          for (const state of ['expired', 'revoked']) {
            await page.goto(base + '/admin/client-websites?previewcase=' + state);
            await page.getByRole('button', { name: '2. Share preview', exact: true }).click();
            await page.getByRole('button', { name: 'Reactivate preview', exact: true }).waitFor();
            assert.equal(await page.getByRole('link', { name: 'Open preview', exact: true }).count(), 0);
            const saveExpiration = page.getByRole('button', { name: 'Save expiration', exact: true });
            assert.ok(await saveExpiration.count() === 0 || await saveExpiration.isDisabled(), 'Inactive links cannot be restored by editing expiration');
            await expirationSelect().selectOption('never');
            await page.getByRole('button', { name: 'Reactivate preview', exact: true }).click();
            await page.getByRole('link', { name: 'Open preview', exact: true }).waitFor();
            assert.equal(await page.evaluate(() => window.previewCalls.filter(call => call.action === 'reactivate').length), 1);
          }
          await page.goto(base + '/admin/client-websites?previewcase=legacy');
          await page.getByRole('button', { name: '2. Share preview', exact: true }).click();
          await page.getByRole('heading', { name: 'Preview Link', exact: true }).waitFor();
          await expirationSelect().waitFor();
          assert.equal(await page.getByLabel('View-only preview URL', { exact: true }).count(), 0);
          assert.equal(await page.getByRole('button', { name: 'Copy link', exact: true }).count(), 0);
          await expirationSelect().selectOption('30d');
          await page.getByRole('button', { name: 'Save expiration', exact: true }).click();
          await page.waitForFunction(() => window.fixture.preview.expiration === '30d');
          assert.equal(await page.evaluate(() => window.fixture.preview.url), null, 'Changing legacy expiration preserves the original unknown URL');
          assert.equal(await page.evaluate(() => window.previewCalls.filter(call => call.action === 'regenerate').length), 0);
          await page.getByRole('button', { name: 'Regenerate preview link', exact: true }).click();
          await page.getByLabel('View-only preview URL', { exact: true }).waitFor();
          await page.goto(base + '/admin/client-websites?previewcase=claimed');
          await page.getByRole('button', { name: '2. Share preview', exact: true }).click();
          await page.getByRole('heading', { name: 'Preview Link', exact: true }).waitFor();
          for (const name of ['Create preview link', 'Reactivate preview', 'Regenerate preview link'])
            assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0, 'Handover closes preview controls');
          assert.equal(await page.getByRole('link', { name: 'Open preview', exact: true }).count(), 0);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
          assert.deepEqual(errors, []);
          console.log(
            JSON.stringify({
              width,
              logo: "upload, wait, preview, save, remove and retry passed",
              create: "pass",
              save: "pass",
              preview: "navigation and no account access",
              previewLifecycle: "permanent links, stable reloads, optional expiration, explicit revoke/reactivate/rotation and handover closure passed",
              proof: "JKTL work and fixture review below demo; safe external links; no horizontal overflow",
              layouts: "three legacy med-spa drafts can opt into their new layout without replacing content",
              delivery: "failed, unknown, accepted and revoke passed",
              handover: "new and existing accounts passed",
              overflow: false,
              pageErrors: errors,
            }),
          );
          await page.close();
        }
        console.log("Browser fixture screenshots: " + dir);
      } catch (error) {
        console.error(error);
        if(browser)for(const context of browser.contexts())for(const page of context.pages()){
          try{
            await page.screenshot({path:path.join(dir,'logo-failure.png'),fullPage:false});
            console.error('OVERFLOW',await page.evaluate(()=>[...document.querySelectorAll('body *')].map(el=>({tag:el.tagName,class:typeof el.className==='string'?el.className:'',right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width,text:el.textContent?.slice(0,70)})).filter(el=>el.right>innerWidth+1&&el.width>0).slice(-10)));
          }catch{}
        }
        console.error('Browser fixture:',dir);
        process.exitCode = 1;
      } finally {
        await browser?.close();
        server.close();
      }
    });
  },
);
