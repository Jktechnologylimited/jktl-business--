// All server actions are mocked. This never creates/publishes a live website.
/* eslint @typescript-eslint/no-require-imports: "off" -- CommonJS browser harness. */
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  artifacts = path.resolve(root, "../exports/multiple-websites-browser");
fs.mkdirSync(artifacts, { recursive: true });
const dir = fs.mkdtempSync(path.join(artifacts, "fixture-"));
const file = (n, s) => {
  const p = path.join(dir, n);
  fs.writeFileSync(p, s);
  return p;
};
const loader = file(
    "loader.cjs",
    `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText`,
  ),
  link = file(
    "link.js",
    `import React from'react';export default function Link({children,...props}){return React.createElement('a',props,children)}`,
  ),
  router = file(
    "router.js",
    `export function useRouter(){return{push:p=>{window.lastRoute=p},refresh:()=>{window.refreshed=true}}}`,
  ),
  lang = file(
    "lang.js",
    `import React from'react';export function T({children}){return React.createElement(React.Fragment,null,children)}`,
  );
const canvas = file(
  "canvas.js",
  `import React from'react';export function TemplateCanvas(){return React.createElement('p',null,'Website preview fixture')}export function BeautyFields(){return null}`,
);
// Scoped WhatsApp styles are not the subject of these website-management checks.
// Keep the real fields/capability hook and compile their class names for the fixture.
const cssModuleLoader = file("css-module-loader.cjs", `module.exports=source=>'module.exports='+JSON.stringify(Object.fromEntries([...source.matchAll(/\\.([a-zA-Z_][a-zA-Z0-9_-]*)/g)].map(match=>[match[1],match[1]])))`);
const store = file(
  "store.js",
  `const params=new URLSearchParams(location.search);export const primary={id:'primary-profile',organizationId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',displayName:'Primary Business',subdomain:params.get('view')==='edit-empty'?'':params.get('view')==='edit-legacy'?'legacy-business-with-a-long-existing-address':'primary-site',websiteTemplateId:'blank-website',websiteRevision:0,published:true,customDomain:params.has('custom')?'primary.example.test':'',customDomainVerified:params.has('custom')};const state={mode:'live',data:{profile:primary},setWebsiteProfile:p=>{window.primaryWasUpdated=true}};export function useBusinessStore(fn){return fn(state)}`,
);
const actions = file(
  "actions.js",
  `import{primary}from'./store.js';const site='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';window.savedSites=[];window.primarySaves=[];window.addressChecks=[];window.renameCalls=[];
const sites=[{id:'primary',kind:'primary',name:'Primary Business',subdomain:primary.subdomain,published:true,url:primary.customDomain?'https://'+primary.customDomain:primary.subdomain?'https://'+primary.subdomain+'.jktl.com.ng':'',templateId:'blank-website',editUrl:'/business/website/template',revision:0},{id:site,kind:'template',name:'Campaign',subdomain:'campaign-site',published:true,url:'https://campaign-site.jktl.com.ng',templateId:'blank-landing',editUrl:'/business/website/template?site='+site,revision:1},{id:'custom',kind:'custom',name:'Custom Project',published:true,url:'https://example.test',editUrl:'/business/custom/custom/portal',subdomain:'',templateId:'',revision:0}];
export async function listBusinessWebsitesAction(){return{canManage:true,canRename:new URLSearchParams(location.search).get('role')!=='manager',sites:sites.map(s=>({...s}))}}
export async function checkWebsiteAddressAction(slug,exclude,context){const check={slug,exclude,context,completed:false};window.addressChecks.push(check);if(slug.startsWith('slow-'))await new Promise(resolve=>setTimeout(resolve,1000));check.completed=true;const taken=['primary','taken-current','slow-taken'].includes(slug);return{available:!taken,error:'',suggestions:slug==='primary'?['primary-online','primary-studio']:slug==='taken-current'?['confirmed-current']:slug==='slow-taken'?['stale-suggestion']:[]}}
export async function createBusinessWebsiteAction(input){window.createdSite=input;return{ok:true,id:site}}
export async function renameBusinessWebsiteAction(input){window.renameCalls.push(input);if(input.subdomain==='just-taken')return{ok:false,error:'That address was just taken. Choose another name or suggestion.'};const current=sites.find(s=>s.id===input.siteId);if(!current||current.subdomain!==input.previousSubdomain)return{ok:false,error:'The website address changed in another session.'};current.subdomain=input.subdomain;current.revision+=1;if(!(current.id==='primary'&&primary.customDomain))current.url='https://'+input.subdomain+'.jktl.com.ng';return{ok:true,subdomain:current.subdomain,url:current.url}}
export async function saveAdditionalWebsiteAction(input){window.savedSites.push(input);return{ok:true,data:{...primary,id:input.id,subdomain:'campaign-site',websiteDocument:input.document,websiteTemplateId:input.templateId,websiteRevision:input.revision+1,published:input.published}}}
export async function saveWebsiteTemplateAction(input){if(!['edit-empty','edit-legacy'].includes(new URLSearchParams(location.search).get('view')))throw Error('Additional site incorrectly used primary save');if(input.revision!==sites[0].revision)return{ok:false,error:'The website changed in another session. Reload before saving.'};sites[0].revision+=1;window.primarySaves.push(input);return{ok:true,data:{...primary,subdomain:sites[0].subdomain,websiteDocument:input.document,websiteTemplateId:input.templateId,websiteRevision:sites[0].revision,published:input.published}}}`,
);
const entry = file(
  "entry.js",
  `import React from'react';import{createRoot}from'react-dom/client';import{SiteList}from${JSON.stringify(path.join(root, "src/components/websites/site-list.tsx"))};import{CreateWebsite}from${JSON.stringify(path.join(root, "src/components/websites/create-website.tsx"))};import{TemplateEditor}from${JSON.stringify(path.join(root, "src/components/templates/TemplateEditor.tsx"))};import{primary}from'./store.js';import{templateDraft}from${JSON.stringify(path.join(root, "src/lib/website-templates.ts"))};const mode=new URLSearchParams(location.search).get('view');const site='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';createRoot(document.getElementById('app')).render(React.createElement('main',{className:'mx-auto max-w-5xl p-4 sm:p-8'},mode==='create'?React.createElement(CreateWebsite,{selected:'law-firm',businessName:'Primary'}):mode==='edit'?React.createElement(TemplateEditor,{initialProfile:{...primary,id:site,subdomain:'campaign-site',websiteTemplateId:'blank-website',websiteDocument:templateDraft('blank-website','Campaign'),published:false},selectedId:'blank-website',siteId:site}):['edit-empty','edit-legacy'].includes(mode)?React.createElement(TemplateEditor,{initialProfile:{...primary,published:mode==='edit-legacy',websiteDocument:templateDraft('blank-website','Primary Business')},selectedId:'blank-website'}):React.createElement(SiteList,{mode:'live'})));`,
);
require("next/dist/compiled/webpack/webpack").webpack(
  {
    mode: "development",
    entry,
    output: { path: dir, filename: "bundle.js" },
    module: {
      rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: loader }, { test: /\.module\.css$/, use: cssModuleLoader }],
    },
    resolve: {
      extensions: [".tsx", ".ts", ".js", ".json"],
      modules: [path.join(root, "node_modules"), "node_modules"],
      alias: {
        "next/link": link,
        "next/navigation": router,
        "@/components/i18n/LanguageProvider": lang,
        "./BeautyFields": canvas,
        "./TemplateCanvas": canvas,
        "@/lib/store": store,
        "@/lib/actions/multiple-website-actions": actions,
        "@/lib/actions/website-template-actions": actions,
        "@": path.join(root, "src"),
      },
    },
    devtool: false,
  },
  async (err, stats) => {
    if (err || stats.hasErrors()) {
      console.error(err || stats.toString({ all: false, errors: true }));
      process.exitCode = 1;
      return;
    }
    // Compile the current source styles so fresh utility classes are exercised
    // even when no Next build exists. This never runs prebuild or migrations.
    const stylesheet = path.join(root, "src/app/globals.css");
    const { css } = await require("postcss")([
      require("@tailwindcss/postcss")({ base: root }),
    ]).process(fs.readFileSync(stylesheet, "utf8"), { from: stylesheet });
    const server = http.createServer((req, res) => {
      res.setHeader(
        "Content-Type",
        req.url === "/bundle.js"
          ? "text/javascript"
          : "text/html;charset=utf-8",
      );
      res.end(
        req.url === "/bundle.js"
          ? fs.readFileSync(path.join(dir, "bundle.js"))
          : '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
              css +
              '</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>',
      );
    });
    server.listen(0, "127.0.0.1", async () => {
      let b;
      try {
        b = await chromium.launch({
          executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
          args: ["--no-sandbox"],
        });
        const base = "http://127.0.0.1:" + server.address().port;
        const assertNoOverflow = async (page, width, label) => {
          const scroll = await page.evaluate(
            () => document.documentElement.scrollWidth,
          );
          if (scroll > width) {
            const overflowing = await page.evaluate(() =>
              [...document.querySelectorAll("body *")]
                .filter(element => element.getBoundingClientRect().right > innerWidth)
                .slice(0, 12)
                .map(element => ({
                  tag: element.tagName,
                  class: element.className,
                  right: element.getBoundingClientRect().right,
                })),
            );
            await page.screenshot({ path: path.join(dir, `overflow-${width}.png`), fullPage: true });
            throw Error(label + " overflow: " + JSON.stringify(overflowing));
          }
        };
        for (const [width, dark] of [
          [1440, false],
          [390, false],
          [390, true],
        ]) {
          const p = await b.newPage({
            viewport: { width, height: 1000 },
            colorScheme: dark ? "dark" : "light",
          });
          const errors = [];
          p.on("pageerror", (e) => errors.push(e.message));
          await p.goto(base);
          await p
            .getByRole("heading", { name: "Campaign", exact: true })
            .waitFor();
          if ((await p.getByRole("link", { name: /Upgrade/ }).count()) < 4)
            throw Error("Upgrade links hidden");
          for (const url of [
            "https://primary-site.jktl.com.ng",
            "https://campaign-site.jktl.com.ng",
            "https://example.test",
          ])
            if (
              !(await p
                .locator('a[href="' + url + '"]')
                .first()
                .isVisible())
            )
              throw Error("Website link hidden");
          await assertNoOverflow(p, width, "Site list");
          await p.screenshot({
            path: path.join(dir, `websites-${width}-${dark}.png`),
            fullPage: true,
          });
          if (
            (await p.getByRole("button", { name: "Change free address", exact: true }).count()) !== 2
          ) throw Error("Owner address controls missing or offered for Custom project");
          const primaryCard = p.locator("article").filter({
            has: p.getByRole("heading", { name: "Primary Business", exact: true }),
          });
          await primaryCard.getByRole("button", { name: "Change free address", exact: true }).click();
          await p.getByRole("heading", { name: "Change free website address", exact: true }).waitFor();
          await p.getByLabel("Choose your free website address", { exact: true }).fill("new-primary");
          await p.getByRole("status").filter({ hasText: "This address is available" }).waitFor();
          await p.getByRole("button", { name: "Review address change", exact: true }).click();
          if ((await p.evaluate(() => window.renameCalls.length)) !== 0)
            throw Error("Address changed before final confirmation");
          if (!(await p.getByText("new-primary.jktl.com.ng", { exact: false }).count()))
            throw Error("New address absent from confirmation");
          await assertNoOverflow(p, width, "Address confirmation");
          await p.screenshot({ path: path.join(dir, `rename-${width}-${dark}.png`), fullPage: true });
          await p.getByRole("button", { name: "Confirm address change", exact: true }).click();
          await p.waitForFunction(() => window.renameCalls.length === 1);
          await p.locator('a[href="https://new-primary.jktl.com.ng"]').first().waitFor();
          const rename = await p.evaluate(() => window.renameCalls[0]);
          if (
            rename.siteId !== "primary" || rename.previousSubdomain !== "primary-site" || rename.subdomain !== "new-primary"
          ) throw Error("Rename targeted the wrong website or address");
          const campaignCard = p.locator("article").filter({
            has: p.getByRole("heading", { name: "Campaign", exact: true }),
          });
          await campaignCard.getByRole("button", { name: "Change free address", exact: true }).click();
          await p.getByLabel("Choose your free website address", { exact: true }).fill("new-campaign");
          await p.getByRole("status").filter({ hasText: "This address is available" }).waitFor();
          await p.getByRole("button", { name: "Review address change", exact: true }).click();
          await p.getByRole("button", { name: "Confirm address change", exact: true }).click();
          await p.locator('a[href="https://new-campaign.jktl.com.ng"]').first().waitFor();
          const additionalRename = await p.evaluate(() => window.renameCalls[1]);
          if (
            additionalRename.siteId !== "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" || additionalRename.previousSubdomain !== "campaign-site"
          ) throw Error("Additional-site rename lost its site identity");
          if (!(await primaryCard.locator('a[href="https://new-primary.jktl.com.ng"]').count()))
            throw Error("Additional-site rename changed the primary address");
          await p.goto(base + "/?custom=1");
          await p.getByRole("heading", { name: "Primary Business", exact: true }).waitFor();
          await primaryCard.getByRole("button", { name: "Change free address", exact: true }).click();
          await p.getByLabel("Choose your free website address", { exact: true }).fill("custom-site-free-address");
          await p.getByRole("status").filter({ hasText: "This address is available" }).waitFor();
          await p.getByRole("button", { name: "Review address change", exact: true }).click();
          await p.getByRole("button", { name: "Confirm address change", exact: true }).click();
          await p.getByRole("status").filter({ hasText: "Website address saved" }).waitFor();
          if (!(await primaryCard.locator('a[href="https://primary.example.test"]').count()))
            throw Error("Free address rename replaced the custom domain link");
          await p.goto(base + "/?role=manager");
          await p.getByRole("heading", { name: "Campaign", exact: true }).waitFor();
          if (await p.getByRole("button", { name: "Change free address", exact: true }).count())
            throw Error("Manager was offered owner-only address changes");
          if (!(await p.getByRole("link", { name: /Edit website/ }).count()))
            throw Error("Manager editing controls disappeared");
          await p.goto(base + "/?view=create");
          const address = p.getByLabel("Choose your free website address", { exact: true });
          const create = p.getByRole("button", { name: "Create website & start editing", exact: true });
          await p
            .getByRole("status")
            .filter({ hasText: "That address is taken" })
            .waitFor();
          await p.getByLabel("Website name", { exact: true }).fill("Hope River Bakery");
          const suggested = await address.inputValue();
          if (!suggested.includes("hope") || !suggested.includes("river"))
            throw Error("Suggested address did not follow the actual website name");
          await p.getByRole("status").filter({ hasText: "This address is available" }).waitFor();
          await address.fill("my-chosen-address");
          await p.getByLabel("Website name", { exact: true }).fill("A Different Business");
          if ((await address.inputValue()) !== "my-chosen-address")
            throw Error("Editing the name overwrote a chosen address");
          await address.fill("slow-available");
          await p.waitForFunction(() => window.addressChecks.some(c => c.slug === "slow-available"));
          await address.fill("taken-current");
          if (!(await create.isDisabled())) throw Error("Unchecked address could be submitted");
          await p.getByRole("button", { name: "confirmed-current.jktl.com.ng", exact: true }).waitFor();
          await p.waitForFunction(() => window.addressChecks.some(c => c.slug === "slow-available" && c.completed));
          if (!(await create.isDisabled())) throw Error("Late available response enabled a taken address");
          await address.fill("slow-taken");
          if (await p.getByRole("button", { name: "confirmed-current.jktl.com.ng", exact: true }).count())
            throw Error("Suggestions from a previous address remained during debounce");
          await p.waitForFunction(() => window.addressChecks.some(c => c.slug === "slow-taken"));
          await address.fill("taken-current");
          await p.getByRole("button", { name: "confirmed-current.jktl.com.ng", exact: true }).waitFor();
          await p.waitForFunction(() => window.addressChecks.some(c => c.slug === "slow-taken" && c.completed));
          if (await p.getByRole("button", { name: "stale-suggestion.jktl.com.ng", exact: true }).count())
            throw Error("Late response replaced suggestions for the current address");
          await address.fill("primary");
          await p
            .getByRole("button", {
              name: "primary-online.jktl.com.ng",
              exact: true,
            })
            .click();
          await p
            .getByRole("status")
            .filter({ hasText: "This address is available" })
            .waitFor();
          await assertNoOverflow(p, width, "Address picker");
          await p.screenshot({ path: path.join(dir, `address-${width}-${dark}.png`), fullPage: true });
          await p
            .getByRole("button", { name: "Create website & start editing" })
            .click();
          await p.waitForFunction(() => window.lastRoute?.includes("?site="));
          if (
            (await p.evaluate(() => window.createdSite.subdomain)) !==
            "primary-online"
          )
            throw Error("Suggestion selection lost");
          if ((await p.evaluate(() => window.createdSite.templateId)) !== "law-firm")
            throw Error("New website did not preserve its selectable professional template");
          await p.goto(base + "/?view=edit");
          await p.getByLabel("Publish website", { exact: false }).check();
          await p
            .getByRole("button", {
              name: "Save & publish website",
              exact: true,
            })
            .click();
          await p.getByRole("heading", { name: "Confirm website publication", exact: true }).waitFor();
          if ((await p.evaluate(() => window.savedSites.length)) !== 0)
            throw Error("Website published before final address confirmation");
          if (!(await p.getByText("campaign-site.jktl.com.ng", { exact: false }).count()))
            throw Error("Publishing confirmation omitted the website address");
          await assertNoOverflow(p, width, "Publication confirmation");
          await p.screenshot({ path: path.join(dir, `publish-${width}-${dark}.png`), fullPage: true });
          await p.getByRole("button", { name: "Confirm & publish", exact: true }).click();
          await p.waitForFunction(
            () => window.lastRoute === "/business/website",
          );
          if (await p.evaluate(() => Boolean(window.primaryWasUpdated)))
            throw Error("Primary store was overwritten");
          const save = await p.evaluate(() => window.savedSites[0]);
          if (
            save.id !== "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" ||
            !save.published
          )
            throw Error("Wrong website saved");
          await p.goto(base + "/?view=edit-empty&role=manager");
          await p.getByText("Ask the business owner to choose a free website address before publishing.", { exact: true }).waitFor();
          await p.getByLabel("Publish website", { exact: false }).check();
          if (!(await p.getByRole("button", { name: "Save & publish website", exact: true }).isDisabled()))
            throw Error("Manager could publish without a reserved address");
          if (await p.getByLabel("Choose your free website address", { exact: true }).count())
            throw Error("Manager was offered empty-address reservation");
          await p.goto(base + "/?view=edit-empty");
          await p.getByLabel("Choose your free website address", { exact: true }).waitFor();
          await p.getByLabel("Publish website", { exact: false }).check();
          const publishPrimary = p.getByRole("button", { name: "Save & publish website", exact: true });
          if (!(await publishPrimary.isDisabled()))
            throw Error("Empty primary address could be published");
          await p.getByLabel("Choose your free website address", { exact: true }).fill("reserved-primary");
          await p.getByRole("status").filter({ hasText: "This address is available" }).waitFor();
          await p.getByRole("button", { name: "Review address change", exact: true }).click();
          if ((await p.evaluate(() => window.renameCalls.length)) !== 0)
            throw Error("Empty primary address was reserved without confirmation");
          await p.getByRole("button", { name: "Confirm address change", exact: true }).click();
          await p.getByRole("status").filter({ hasText: "Website address reserved" }).waitFor();
          const reserve = await p.evaluate(() => window.renameCalls[0]);
          if (reserve.siteId !== "primary" || reserve.previousSubdomain !== "" || reserve.subdomain !== "reserved-primary")
            throw Error("Empty-address reservation did not target the existing primary site");
          await publishPrimary.click();
          await p.getByRole("heading", { name: "Confirm website publication", exact: true }).waitFor();
          if ((await p.evaluate(() => window.primarySaves.length)) !== 0)
            throw Error("Primary website published before final confirmation");
          if (!(await p.getByText("https://reserved-primary.jktl.com.ng", { exact: true }).count()))
            throw Error("Primary publication omitted its newly reserved address");
          await p.getByRole("button", { name: "Confirm & publish", exact: true }).click();
          await p.waitForFunction(() => window.lastRoute === "/business/website");
          if (!(await p.evaluate(() => window.primarySaves[0]?.published)))
            throw Error("Primary website was not published after address confirmation");
          if ((await p.evaluate(() => window.primarySaves[0]?.revision)) !== 1)
            throw Error("Primary publication did not use the revision after reserving its address");
          await p.goto(base + "/?view=edit-legacy");
          const legacyAddress = "legacy-business-with-a-long-existing-address";
          await p.locator('a[href="https://' + legacyAddress + '.jktl.com.ng"]').waitFor();
          if (await p.getByLabel("Choose your free website address", { exact: true }).count())
            throw Error("Existing long website address was forced into address selection");
          await p.getByRole("link", { name: "Choose a different address in My websites", exact: true }).waitFor();
          await p.getByRole("button", { name: "Save & publish website", exact: true }).click();
          await p.getByRole("heading", { name: "Confirm website publication", exact: true }).waitFor();
          if (!(await p.getByText("https://" + legacyAddress + ".jktl.com.ng", { exact: true }).count()))
            throw Error("Existing long website address was missing from publication confirmation");
          await assertNoOverflow(p, width, "Legacy address confirmation");
          await p.getByRole("button", { name: "Confirm & publish", exact: true }).click();
          await p.waitForFunction(() => window.lastRoute === "/business/website");
          if ((await p.evaluate(() => window.renameCalls.length)) !== 0)
            throw Error("Republishing changed an existing long website address");
          if (!(await p.evaluate(() => window.primarySaves[0]?.published)))
            throw Error("Existing long website address could not be republished");
          if (errors.length) throw Error(errors.join(";"));
          console.log(
            JSON.stringify({
              width,
              dark,
              list: "all links and upgrade visible",
              address: "name suggestions, chosen values, stale checks and creation passed",
              rename: "owner only, isolated, explicitly confirmed, custom domain preserved",
              publish: "explicitly confirmed; empty primary preserves revision; existing long address retained",
              errors,
            }),
          );
          await p.close();
        }
        console.log("Screenshots:", dir);
      } catch (e) {
        console.error(e);
        process.exitCode = 1;
      } finally {
        if (b) await b.close();
        server.close();
      }
    });
  },
);
