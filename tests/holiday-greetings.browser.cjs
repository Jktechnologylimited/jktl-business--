// Real holiday UI with isolated, in-memory server actions. No database or email provider.
/* eslint @typescript-eslint/no-require-imports: "off" -- CommonJS browser fixture. */
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."), artifacts = path.resolve(root, "../exports/holiday-greetings-browser");
fs.mkdirSync(artifacts, { recursive: true });
const dir = fs.mkdtempSync(path.join(artifacts, "fixture-"));
function file(name, contents) { const target = path.join(dir, name); fs.writeFileSync(target, contents); return target; }
const loader = file("loader.cjs", `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText`);
const link = file("link.js", "import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children)}");
const actions = file("actions.js", `
window.holidayCalls=[];
const empty={eligible:12,queued:0,accepted:0,failed:0,unknown:0,suppressed:0};
const christmas={id:'11111111-1111-4111-8111-111111111111',occasionKey:'christmas',name:'Christmas Day',kind:'fixed',year:2026,sendDate:'2026-12-25',sendTime:'08:00',dateVerified:true,subject:'Season’s greetings from JKTL Business!',message:'Hello {{businessName}},\\n\\nWe wish you a joyful celebration.\\n\\nWarm wishes,',enabled:false,status:'DRAFT',revision:1,counts:{...empty}};
const eid={...christmas,id:'22222222-2222-4222-8222-222222222222',occasionKey:'eid-al-fitr',name:'Eid al-Fitr',kind:'verified',sendDate:'',dateVerified:false,subject:'Eid al-Fitr greetings from JKTL Business!'};
const data={installed:true,enabled:false,authorizedAdminEmail:'communications@example.test',campaigns:[christmas,eid],schedule:{timezone:'Africa/Lagos',cadence:'Daily at 08:00 WAT',note:'Same-day queue only.'},configurationIssues:[],eligibility:{eligible:12,notOptedIn:40,suppressed:3,ineligible:2,deduplicated:4},recentResults:[{id:'history-1',campaignId:christmas.id,recipient:'o***@example.test',state:'ACCEPTED',updatedAt:'2026-01-01T07:10:00Z'},{id:'history-2',campaignId:christmas.id,recipient:'f***@example.test',state:'UNKNOWN',updatedAt:'2026-01-01T07:12:00Z',detail:'Provider response needs review before retry.'}]};
if(new URLSearchParams(location.search).has('stored-dates')){
  christmas.sendDate=new Date(2026,11,25);
  eid.sendDate=null;
  data.campaigns.push(
    {...christmas,id:'33333333-3333-4333-8333-333333333333',occasionKey:'iso-date',name:'ISO Date Occasion',kind:'custom',sendDate:'2026-10-01T00:00:00.000Z'},
    {...christmas,id:'44444444-4444-4444-8444-444444444444',occasionKey:'malformed-date',name:'Malformed Date Occasion',kind:'custom',sendDate:'not-a-date'},
    {...christmas,id:'55555555-5555-4555-8555-555555555555',occasionKey:'impossible-date',name:'Impossible Date Occasion',kind:'custom',sendDate:'2026-02-30'}
  );
  data.recentResults.push(
    {...data.recentResults[0],id:'history-null',recipient:'n***@example.test',updatedAt:null},
    {...data.recentResults[0],id:'history-malformed',recipient:'m***@example.test',updatedAt:'not-a-timestamp'},
    {...data.recentResults[0],id:'history-invalid-date',recipient:'i***@example.test',updatedAt:new Date(NaN)}
  );
}
if(new URLSearchParams(location.search).has('empty')){data.campaigns=[];data.recentResults=[];}
if(new URLSearchParams(location.search).has('missing')){data.installed=false;data.configurationIssues=['Install migration 093 before using holiday greetings.'];}
if(new URLSearchParams(location.search).has('unconfigured')){data.configurationIssues=['Configure an authorized Reply-To mailbox.'];}
export async function getHolidayAdminData(){return structuredClone(data)}
function result(){if(window.failNext){window.failNext=false;return{ok:false,error:'This campaign changed. Reload before saving.'}}return{ok:true}}
export async function saveHolidayCampaign(input){window.holidayCalls.push({action:'save',input});const r=result();if(!r.ok)return r;const existing=data.campaigns.find(c=>c.id===input.id);if(existing)Object.assign(existing,input,{status:'DRAFT',enabled:false,revision:existing.revision+1});else data.campaigns.push({...input,id:'33333333-3333-4333-8333-333333333333',enabled:false,status:'DRAFT',revision:1,counts:{...empty}});return r}
export async function setHolidayGlobalEnabled(enabled){window.holidayCalls.push({action:'global',enabled});data.enabled=enabled;return{ok:true}}
export async function setHolidayCampaignState(id,revision,action,confirmProduction){window.holidayCalls.push({action,id,revision,confirmProduction});const c=data.campaigns.find(c=>c.id===id);Object.assign(c,{status:action==='approve'?'APPROVED':action==='pause'?'PAUSED':'CANCELLED',enabled:action==='approve',revision:c.revision+1});return{ok:true}}
export async function previewHolidayCampaign(input){window.holidayCalls.push({action:'preview',input});return{subject:input.subject,html:'<!doctype html><html><body style="margin:0;background:#fffaf0;color:#112055;font:16px Arial"><div style="max-width:600px;margin:auto;padding:24px"><h1>JKTL Business</h1><p>Hello Sample Business,</p><p>A warm greeting from your JKTL Business team.</p><p>Communication preferences</p></div></body></html>',text:'Hello Sample Business,\\nA warm greeting from JKTL Business.\\nCommunication preferences'}}
export async function sendHolidayTest(id){window.holidayCalls.push({action:'test',id,to:data.authorizedAdminEmail});return{ok:true}}
`);
const entry = file("entry.js", `import React from 'react';import{createRoot}from'react-dom/client';import{HolidayGreetings}from${JSON.stringify(path.join(root, "src/components/mail/holiday-greetings.tsx"))};import{getHolidayAdminData}from${JSON.stringify(actions)};getHolidayAdminData().then(initial=>createRoot(document.getElementById('app')).render(React.createElement('main',{className:'mx-auto min-w-0 max-w-7xl p-3 sm:p-8'},React.createElement(HolidayGreetings,{initial}))));`);

async function run() {
  const stylesheet = path.join(root, "src/app/globals.css");
  const { css } = await require("postcss")([require("@tailwindcss/postcss")({ base: root })]).process(fs.readFileSync(stylesheet, "utf8"), { from: stylesheet });
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", req.url === "/bundle.js" ? "text/javascript" : "text/html;charset=utf-8");
    res.end(req.url === "/bundle.js" ? fs.readFileSync(path.join(dir, "bundle.js")) : '<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Holiday UI fixture</title><style>' + css + '</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  const results = [];
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
    const base = "http://127.0.0.1:" + server.address().port;
    for (const width of [1440, 390, 320]) {
      const timezoneId = { 1440: "Africa/Lagos", 390: "America/Los_Angeles", 320: "Asia/Tokyo" }[width];
      const page = await browser.newPage({ viewport: { width, height: 1000 }, timezoneId }), errors = [], unexpected = [];
      await page.addInitScript(() => {
        const RealDate = Date, fixed = "2026-06-01T06:00:00.000Z";
        window.Date = new Proxy(RealDate, {
          construct(Target, args) { return Reflect.construct(Target, args.length ? args : [fixed]); },
          get(Target, key) { return key === "now" ? () => new RealDate(fixed).getTime() : Reflect.get(Target, key); },
        });
      });
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => { if (new URL(route.request().url()).origin !== base) { unexpected.push(route.request().url()); route.abort(); } else route.continue(); });
      const noOverflow = async label => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + " overflow at " + width);
      const calls = async () => page.evaluate(() => window.holidayCalls);
      const selectOccasion = async (key, name) => width >= 1280 ? page.getByRole("button", { name: new RegExp(name) }).click() : page.getByLabel("Occasion", { exact: true }).selectOption(key);
      await page.goto(base);
      await page.getByRole("heading", { name: "Holiday greetings", exact: true }).waitFor();
      assert.deepEqual(await calls(), [], "Loading the UI must not mutate or send");
      await page.getByText("Automation off", { exact: true }).waitFor();
      await page.getByText("Daily processing · 08:00 WAT", { exact: true }).waitFor();
      await selectOccasion("christmas", "Christmas Day");
      const approve = page.getByRole("button", { name: "Approve & enable campaign", exact: true });
      const approvalCheck = page.getByRole("checkbox", { name: /I approve the saved subject/ });
      assert.ok(await approve.isDisabled(), "Explicit approval checkbox required");
      await noOverflow("Initial state");
      await page.screenshot({ path: path.join(dir, `campaign-${width}.png`), fullPage: true });
      await page.getByText("Review recipient eligibility", { exact: true }).click();
      await page.getByText("No seasonal consent", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Preview draft", exact: true }).click();
      await page.getByTitle("Desktop holiday email preview").waitFor();
      await page.getByRole("button", { name: "Mobile", exact: true }).click();
      await page.getByTitle("Mobile holiday email preview").waitFor();
      await noOverflow("Mobile email preview");
      await page.screenshot({ path: path.join(dir, `preview-${width}.png`), fullPage: true });
      await page.getByRole("button", { name: "Plain text", exact: true }).click();
      await page.getByText("Hello Sample Business,", { exact: false }).waitFor();
      await page.getByLabel("Email subject", { exact: true }).fill("A thoughtful Christmas greeting");
      assert.equal(await page.locator("iframe").count(), 0, "Unsaved edits invalidate the prior preview");
      assert.ok(await approvalCheck.isDisabled(), "Unsaved edits cannot be approved");
      assert.ok(await page.getByRole("button", { name: "Send test to my admin email", exact: true }).isDisabled());
      await page.evaluate(() => window.failNext = true);
      await page.getByRole("button", { name: "Save draft", exact: true }).click();
      await page.getByRole("alert").filter({ hasText: "This campaign changed" }).waitFor();
      await page.getByRole("button", { name: "Save draft", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Draft saved" }).waitFor();
      assert.ok(await approve.isDisabled());
      await approvalCheck.check();
      await approve.click();
      await page.getByRole("button", { name: "Approved & enabled", exact: true }).waitFor();
      await page.getByText("Automation off", { exact: true }).waitFor();
      const approved = (await calls()).filter(c => c.action === "approve");
      assert.equal(approved.length, 1); assert.equal(approved[0].confirmProduction, true);
      await page.getByRole("button", { name: "Pause unsent", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Campaign paused" }).waitFor();
      await page.getByRole("button", { name: "Cancel unsent", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Campaign cancelled" }).waitFor();
      await page.getByRole("button", { name: "Send test to my admin email", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Test submitted" }).waitFor();
      const test = (await calls()).find(c => c.action === "test");
      assert.equal(test.to, "communications@example.test"); assert.equal(Object.keys(test).length, 3, "No arbitrary recipient parameter");
      await page.getByRole("button", { name: "Enable automation", exact: true }).click();
      await page.getByText("Automation on", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Turn automation off", exact: true }).click();
      await page.getByText("Automation off", { exact: true }).waitFor();
      await selectOccasion("eid-al-fitr", "^Eid al-Fitr");
      const verification = page.getByRole("checkbox", { name: /I have verified Eid al-Fitr/ });
      assert.ok(await verification.isDisabled()); assert.ok(await approve.isDisabled());
      await page.getByLabel("Scheduled date", { exact: false }).fill("2026-06-20");
      await verification.check();
      await page.getByRole("button", { name: "Save draft", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Draft saved" }).waitFor();
      assert.ok(await approvalCheck.isEnabled());
      await page.getByRole("button", { name: "Add an occasion", exact: true }).click();
      await page.getByLabel("Occasion name", { exact: true }).fill("JKTL Customer Appreciation Day");
      await page.getByLabel("Scheduled date", { exact: false }).fill("2026-10-01");
      await page.getByLabel("Email subject", { exact: true }).fill("Thank you for being part of JKTL Business");
      await page.getByLabel("Greeting message", { exact: false }).fill("Hello {{businessName}},\n\nThank you for choosing JKTL Business.\n\nWarm wishes,");
      await page.getByRole("button", { name: "Save draft", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Draft saved" }).waitFor();
      assert.equal((await calls()).filter(c => c.action === "save").at(-1).input.occasionKey, "jktl-customer-appreciation-day");
      await noOverflow("Custom occasion");
      await selectOccasion("new-year", "New Year's Day");
      await page.getByText("This date’s daily approval window has passed.", { exact: false }).waitFor();
      assert.ok(await approve.isDisabled());
      await page.getByLabel("Calendar year", { exact: true }).fill("2027");
      assert.equal(await page.getByLabel("Scheduled date", { exact: false }).inputValue(), "2027-01-01");
      await page.goto(base + "/?stored-dates");
      await page.getByRole("heading", { name: "Holiday greetings", exact: true }).waitFor();
      for (const [key, name, date] of [
        ["christmas", "Christmas Day", "2026-12-25"],
        ["iso-date", "ISO Date Occasion", "2026-10-01"],
        ["eid-al-fitr", "^Eid al-Fitr", ""],
        ["malformed-date", "Malformed Date Occasion", ""],
        ["impossible-date", "Impossible Date Occasion", ""],
      ]) {
        await selectOccasion(key, name);
        assert.equal(await page.getByLabel("Scheduled date", { exact: false }).inputValue(), date, name + " calendar input in " + timezoneId);
        const occasion = width >= 1280 ? page.getByRole("button", { name: new RegExp(name) }) : page.getByLabel("Occasion", { exact: true }).locator(`option[value="${key}"]`);
        assert.match(await occasion.textContent(), date ? new RegExp(key === "christmas" ? "25 Dec 2026" : "1 Oct 2026") : /Date not confirmed/);
        if (!date) assert.equal(await page.getByRole("checkbox", { name: /I approve the saved subject.*Date not confirmed/ }).count(), 1, "Approval summary uses the safe date label");
      }
      const pastResults = page.locator('section[aria-label="Past campaign results"]');
      assert.equal(await pastResults.getByText(/Date unavailable$/).count(), 3, "Invalid result timestamps have a safe fallback");
      assert.equal(await pastResults.getByText(/WAT$/).count(), 2, "Valid result timestamps retain Lagos labels");
      assert.deepEqual(await calls(), [], "Reading persisted date fixtures must not mutate or send");
      await noOverflow("Persisted date variants");
      await page.screenshot({ path: path.join(dir, `stored-dates-${width}.png`), fullPage: true });
      await page.goto(base + "/?empty");
      await page.getByRole("heading", { name: "Holiday greetings", exact: true }).waitFor();
      await selectOccasion("christmas", "Christmas Day");
      assert.equal(await page.getByLabel("Scheduled date", { exact: false }).inputValue(), "2026-12-25", "An empty database keeps the built-in date seeds");
      assert.ok(await page.getByRole("button", { name: "Approve & enable campaign", exact: true }).isDisabled());
      await page.getByText("No holiday email outcomes have been recorded yet.", { exact: true }).waitFor();
      assert.deepEqual(await calls(), [], "An empty saved-campaign list must not mutate or send");
      await noOverflow("Empty saved campaigns");
      await page.goto(base + "/?missing");
      await page.getByRole("alert").filter({ hasText: "Holiday greetings are unavailable" }).waitFor();
      assert.ok(await page.getByRole("button", { name: "Save draft", exact: true }).isDisabled());
      assert.deepEqual(await calls(), [], "Missing migration UI must be inert");
      await page.goto(base + "/?unconfigured");
      await selectOccasion("christmas", "Christmas Day");
      assert.ok(await page.getByRole("button", { name: "Enable automation", exact: true }).isDisabled());
      assert.ok(await page.getByRole("checkbox", { name: /I approve the saved subject/ }).isDisabled());
      await noOverflow("Unconfigured state");
      assert.deepEqual(errors, [], "Browser errors"); assert.deepEqual(unexpected, [], "External network calls");
      results.push({ width, timezoneId, passed: true, overflow: false, checks: "draft editing, stale error/retry, desktop/mobile/text previews, eligibility, explicit approval, global switch, pause/cancel, admin-only test, Eid verification, custom occasion, fixed-year calculation, Date/ISO/null/malformed persisted dates and result timestamps, empty campaigns, expired/missing/configuration guards", browserErrors: errors, externalRequests: unexpected });
      console.log(JSON.stringify(results.at(-1))); await page.close();
    }
    fs.writeFileSync(path.join(dir, "results.json"), JSON.stringify({ passed: true, results }, null, 2));
    console.log("Screenshots:", dir);
  } finally { if (browser) await browser.close(); server.close(); }
}
require("next/dist/compiled/webpack/webpack").webpack({ mode: "development", entry, output: { path: dir, filename: "bundle.js" }, module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: loader }] }, resolve: { extensions: [".tsx", ".ts", ".js", ".json"], modules: [path.join(root, "node_modules"), "node_modules"], alias: { "next/link": link, "@/lib/actions/holiday-actions": actions, "@": path.join(root, "src") } }, devtool: false }, (error, stats) => {
  if (error || stats.hasErrors()) { console.error(error || stats.toString({ all: false, errors: true })); process.exitCode = 1; return; }
  run().catch(error => { console.error(error); process.exitCode = 1; });
});
