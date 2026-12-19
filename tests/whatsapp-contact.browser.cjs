/* eslint-disable @typescript-eslint/no-require-imports -- Local-only Playwright fixture; never sends WhatsApp messages or modifies accounts. */
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const { chromium } = require("playwright");
const repo = path.resolve(__dirname, ".."), dir = path.resolve(repo, "../exports/whatsapp-contact-browser");
fs.mkdirSync(dir,{recursive:true});
const file=(name,text)=>{const target=path.join(dir,name);fs.writeFileSync(target,text);return target;};
const loader=file("typescript.cjs",`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;`);
const cssLoader=file("css.cjs",`const loader=require(${JSON.stringify(require.resolve("next/dist/build/webpack/loaders/css-loader/src"))}).default;module.exports=function(source){const options=this.getOptions(),context=Object.create(this);Object.defineProperties(context,{currentTraceSpan:{value:{traceChild:()=>({traceAsyncFn:fn=>fn(),setAttribute(){}})}},getOptions:{value:()=>({...options,postcss:async()=>({postcss:require(${JSON.stringify(require.resolve("postcss"))})})})}});return loader.call(context,source)};`);
const styles=file("styles.cjs",`module.exports=source=>source.replace('export default ___CSS_LOADER_EXPORT___;', 'const style=document.createElement("style");style.textContent=___CSS_LOADER_EXPORT___.toString();document.head.appendChild(style);export default ___CSS_LOADER_EXPORT___.locals;');`);
const link=file("link.tsx",`import React from'react';export default function Link(props){return <a {...props}/>}`);
const entry=file("entry.tsx",`
import React,{useState,useRef}from'react';import{createRoot}from'react-dom/client';
import{WebsiteWhatsApp,WebsiteWhatsAppPreview}from${JSON.stringify(path.join(repo,"src/components/whatsapp/website-whatsapp.tsx"))};
import{WebsiteWhatsAppSettingsFields}from${JSON.stringify(path.join(repo,"src/components/whatsapp/website-whatsapp-settings.tsx"))};
import{ProductCapabilitiesProvider}from${JSON.stringify(path.join(repo,"src/components/features/product-capabilities.tsx"))};
import{DEFAULT_PRODUCT_CAPABILITIES}from${JSON.stringify(path.join(repo,"src/lib/product-capability-model.ts"))};
import{templateDraft,parseWebsiteDocument}from${JSON.stringify(path.join(repo,"src/lib/website-templates.ts"))};
function App(){const[doc,setDoc]=useState(()=>templateDraft('hair-salon','Test Merchant')),[enabled,toggle]=useState(true),[preview,setPreview]=useState(false),[saved,setSaved]=useState(''),frame=useRef(null);window.fixtureDocument=doc;
return <ProductCapabilitiesProvider value={{...DEFAULT_PRODUCT_CAPABILITIES,whatsappClickToChat:enabled}}><main className="mx-auto max-w-2xl space-y-6 p-4 pb-40"><h1 className="text-2xl font-semibold">Website Settings</h1><button onClick={()=>toggle(v=>!v)}>Toggle global capability</button><button onClick={()=>setPreview(v=>!v)}>Toggle iframe preview</button>{!preview?<><WebsiteWhatsAppSettingsFields value={doc} onChange={setDoc}/><button onClick={()=>{try{parseWebsiteDocument(doc);setSaved('Website draft validated')}catch(e){setSaved(e.message)}}}>Validate draft</button><p role="status">{saved}</p><WebsiteWhatsApp document={doc} pagePath="contact"/></>:<><iframe title="Long mobile website preview" ref={frame} style={{width:'100%',height:2800,border:'1px solid #aaa'}} srcDoc='<html><body style="margin:0;background:#eee"><h1>Merchant website preview</h1></body></html>'/><WebsiteWhatsAppPreview document={doc} boundaryRef={frame}/></>}</main></ProductCapabilitiesProvider>};createRoot(document.getElementById('app')).render(<App/>);
`);
require("next/dist/compiled/webpack/webpack").webpack({mode:"development",entry,output:{path:dir,filename:"bundle.js"},module:{rules:[{test:/\.(tsx?|jsx)$/,exclude:/node_modules/,use:loader},{test:/\.module\.css$/,use:[styles,{loader:cssLoader,options:{url:false,import:false,modules:{getLocalIdent:(_,__,name)=>"whatsapp_fixture_"+name,namedExport:false}}}]}]},resolve:{extensions:[".tsx",".ts",".js",".json"],modules:[path.join(repo,"node_modules"),"node_modules"],alias:{"next/link":link,"@":path.join(repo,"src")}},devtool:false},async(error,stats)=>{
 if(error||stats.hasErrors()){console.error(error||stats.toString({all:false,errors:true}));process.exitCode=1;return;}
 const stylesheet=path.join(repo,"src/app/globals.css");
 const {css}=await require("postcss")([require("@tailwindcss/postcss")({base:repo})]).process(fs.readFileSync(stylesheet,"utf8"),{from:stylesheet});
 const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>`;
 const server=http.createServer((request,response)=>{response.setHeader("Content-Type",request.url==="/bundle.js"?"application/javascript":"text/html");response.end(request.url==="/bundle.js"?fs.readFileSync(path.join(dir,"bundle.js")):html);});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({executablePath:"/usr/bin/chromium",args:["--no-sandbox"]});
 try{
  for(const width of [1440,390,320]){
   const page=await browser.newPage({viewport:{width,height:900}}), errors=[],external=[];
   page.on("pageerror",error=>errors.push(error.message));page.on("request",request=>{if(!request.url().startsWith("http://127.0.0.1:"))external.push(request.url());});
   await page.goto(`http://127.0.0.1:${server.address().port}/`);
   await page.getByText("WhatsApp & Chat",{exact:true}).click();
   assert.equal(await page.locator('a[href^="https://wa.me/"]').count(),0);
   await page.getByLabel("Business WhatsApp number",{exact:true}).fill("08031234567");
   await page.getByLabel("Show the WhatsApp website button",{exact:true}).check();
   const float=page.locator("a.whatsapp_fixture_floating");await float.waitFor();
   assert.match(await float.getAttribute("href"),/^https:\/\/wa.me\/2348031234567\?text=/);
   await page.getByLabel("Default enquiry message",{exact:true}).fill("Hello & welcome? Help with a facial");
   assert.equal(new URL(await float.getAttribute("href")).searchParams.get("text"),"Hello & welcome? Help with a facial");
   await page.getByLabel("Button position",{exact:true}).selectOption("right");
   assert.match(await float.getAttribute("class"),/right/);
   await page.getByLabel("Also show WhatsApp on the contact page",{exact:true}).check();
   assert.equal(await page.getByRole("region",{name:"WhatsApp contact"}).count(),1);
   await page.getByLabel("Also show WhatsApp on the contact page",{exact:true}).uncheck();
   assert.equal(await page.getByRole("region",{name:"WhatsApp contact"}).count(),0);
   await page.getByRole("button",{name:"Validate draft",exact:true}).click();await page.getByText("Website draft validated",{exact:true}).waitFor();
   await page.getByLabel("Business WhatsApp number",{exact:true}).fill("123");
   assert.equal(await page.getByLabel("Business WhatsApp number",{exact:true}).getAttribute("aria-invalid"),"true");assert.equal(await float.count(),0);
   await page.getByRole("button",{name:"Validate draft",exact:true}).click();await page.getByRole("status").getByText(/valid WhatsApp number/).waitFor();
   await page.getByLabel("Business WhatsApp number",{exact:true}).fill("+44 7700 900123");
   await float.waitFor();assert.match(await float.getAttribute("href"),/wa.me\/447700900123/);assert.equal(await page.locator('a[href*="2348031234567"]').count(),0);
   await page.getByRole("button",{name:"Toggle global capability",exact:true}).click();assert.equal(await float.count(),0);await page.getByText("Website WhatsApp buttons are currently paused.",{exact:false}).waitFor();
   await page.getByRole("button",{name:"Toggle global capability",exact:true}).click();await float.waitFor();
   assert.equal(await page.getByRole("link",{name:"Automation setup",exact:true}).getAttribute("href"),"/business/settings/whatsapp");
   await page.screenshot({path:path.join(dir,`settings-${width}.png`),fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.getByRole("button",{name:"Toggle iframe preview",exact:true}).click();await float.waitFor();
   await page.evaluate(()=>window.scrollTo(0,450));await page.waitForTimeout(150);
   const box=await float.boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=900);
   await page.screenshot({path:path.join(dir,`preview-${width}.png`)});
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   console.log(`PASS WhatsApp settings and long iframe preview: ${width}px; no external requests`);await page.close();
  }
 }catch(error){console.error(error);process.exitCode=1;}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
