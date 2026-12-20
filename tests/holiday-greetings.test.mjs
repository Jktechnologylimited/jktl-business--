// Disposable PostgreSQL and mocked provider responses only: no real email or DB.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import ts from 'typescript';
import {PGlite} from '@electric-sql/pglite';
import * as model from '../src/lib/holidays/model.ts';
import * as addresses from '../src/lib/mail/addresses.ts';
import * as permissions from '../src/lib/admin-permissions.ts';
import {uncertainProviderRejection} from '../src/lib/mail/provider-outcome.ts';
function load(file,deps={}) {
  const m={exports:{}};
  new Function('require','module','exports',ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>{if(!(n in deps))throw Error('Missing fixture '+n);return deps[n];},m,m.exports);
  return m.exports;
}
const layout=load('../src/lib/mail/layout.ts',{'./addresses':addresses});
const store=load('../src/lib/holidays/store.ts',{'./model':model});
const render=load('../src/lib/holidays/render.ts',{'@/lib/mail/layout':layout});
const delivery=load('../src/lib/holidays/delivery.ts',{'server-only':{},'@/lib/admin-permissions':permissions,'@/lib/mail/composed-delivery':{paceSubmission:async()=>{}},'./store':store,'./render':render});
async function fixture() {
  const db=new PGlite();
  for(const f of readdirSync(new URL('../migrations/',import.meta.url)).filter(s=>s.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8').replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/g,''));
  const q=async(sql,p=[]) =>(await db.query(sql,p)).rows;
  const a=(await q("INSERT INTO admin_users(name,email,password_hash,role) VALUES('Owner','admin@example.test','fixture','owner') RETURNING *"))[0];
  const today=(await q("SELECT (now() AT TIME ZONE 'Africa/Lagos')::date::text AS date_value"))[0].date_value;
  let allowed=true,tests=[];
  const actions=load('../src/lib/actions/holiday-actions.ts',{'@/lib/admin-session':{requireAdminCapability:async()=>{if(!allowed)throw Error('Denied');return a;}},'@/lib/custom/service':{query:q},'next/cache':{revalidatePath:()=>{}},'@/lib/support/service':{rate:async()=>{}},'@/lib/email':{sendMailPreview:async(...p)=>{tests.push(p);return{ok:true};}},'@/lib/mail/service':{currentBranding:async()=>layout.DEFAULT_BRANDING},'@/lib/mail/layout':layout,'@/lib/mail/addresses':addresses,'@/lib/holidays/store':store,'@/lib/holidays/render':render,'@/lib/holidays/model':model});
  async function owner(email,slug,{opt=true,suppressed=false,prospect=false,demo=false}={}) {
    const u=(await q("INSERT INTO users(name,email,password_hash) VALUES('Fixture',$1,'fixture') ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id",[email]))[0];
    const o=(await q('INSERT INTO organizations(name,slug,is_prospect) VALUES($1,$1,$2) RETURNING id',[slug,prospect]))[0];
    await q("INSERT INTO organization_members(organization_id,user_id,name,email,role) VALUES($1,$2,'Owner',$3,'owner')",[o.id,u.id,email]);
    if(demo) await q("UPDATE organizations SET slug='demo' WHERE id=$1",[o.id]);
    await q('INSERT INTO email_preferences(email,seasonal_opt_in,marketing_suppressed) VALUES(lower($1),$2,$3) ON CONFLICT(email) DO UPDATE SET seasonal_opt_in=$2,marketing_suppressed=$3',[email,opt,suppressed]);
    return{userId:u.id,orgId:o.id};
  }
  const input=(key='custom-day',date=today)=>({occasionKey:key,name:'Customer appreciation day',kind:'custom',year:Number(date.slice(0,4)),sendDate:date,sendTime:'00:00',dateVerified:false,subject:'Warm wishes from JKTL',message:'Hello {{businessName}},\n\nThank you for being part of JKTL Business.',revision:0});
  async function campaign(key='custom-day',date=today) {
    assert.equal((await actions.saveHolidayCampaign(input(key,date))).ok,true);
    const c=(await q('SELECT * FROM holiday_campaigns WHERE occasion_key=$1',[key]))[0];
    // A fixture approved before the existing daily sweep; no live activation.
    await q("UPDATE holiday_campaigns SET enabled=true,status='APPROVED',approved_by=$2,approved_at=now() WHERE id=$1",[c.id,a.id]);
    return c;
  }
  return{db,q,a,today,owner,input,campaign,actions,tests,setAllowed:v=>{allowed=v;}};
}
test('Lagos date boundaries, Gregorian Easter, Eid verification type and daily scheduling validation',()=>{
  assert.equal(model.holidayDate('easter',2026),'2026-04-05');
  assert.equal(model.holidayDate('easter',2027),'2027-03-28');
  assert.equal(model.holidayDate('easter',2028),'2028-04-16');
  assert.equal(model.holidayDate('new-year',2028),'2028-01-01');
  assert.equal(model.holidayDate('christmas',2028),'2028-12-25');
  assert.equal(model.holidayDate('eid-al-fitr',2028),'');
  assert.equal(model.lagosDate(new Date('2026-12-31T23:15:00Z')),'2027-01-01');
  assert.deepEqual(model.holidayWindow('2028-02-29','08:00'),{startsAt:'2028-02-29T07:00:00.000Z',endsAt:'2028-02-29T23:00:00.000Z'});
  const eid={occasionKey:'eid-al-fitr',name:'Eid al-Fitr',kind:'verified',year:2028,sendDate:'',sendTime:'08:00',dateVerified:false,subject:'Eid greetings',message:'Warm wishes to everyone celebrating.',revision:0};
  assert.equal(model.parseHolidayInput(eid).sendDate,'');
  assert.throws(()=>model.parseHolidayInput({...eid,kind:'custom',sendDate:'2028-01-01'}),/verification/);
  assert.throws(()=>model.parseHolidayInput({...eid,sendTime:'09:00'}),/08:00/);
  assert.throws(()=>model.holidayWindow('2028-02-30','08:00'),/valid/);
});
test('migrations stay disabled, consent and account eligibility deduplicate only registered owners',async()=>{
  const f=await fixture();try {
    assert.equal((await f.q('SELECT enabled FROM holiday_greeting_settings'))[0].enabled,false);
    await f.owner('owner@example.test','one');await f.owner('owner@example.test','two');
    await f.owner('no-consent@example.test','none',{opt:false});
    await f.owner('suppressed@example.test','suppressed',{suppressed:true});
    await f.owner('prospect@example.test','prospect',{prospect:true});
    await f.owner('demo@example.test','fixture-demo',{demo:true});
    await f.owner('legacy@example.test','legacy');
    await f.q("INSERT INTO prospects(business_name,email,suppressed) VALUES('Legacy optout','legacy@example.test',true)");
    assert.deepEqual(await store.holidayEligibility(f.q),{eligible:1,notOptedIn:1,suppressed:2,ineligible:2,deduplicated:1});
    await f.actions.saveHolidayCampaign(f.input());
    const c=(await f.q('SELECT * FROM holiday_campaigns'))[0];assert.equal(c.enabled,false);assert.equal(c.status,'DRAFT');assert.equal(c.approved_at,null);
    assert.equal((await store.enqueueHolidayNotices(f.q,10)).length,0);
    assert.equal((await f.actions.setHolidayCampaignState(c.id,c.revision,'approve',false)).ok,false);
    f.setAllowed(false);assert.equal((await f.actions.setHolidayGlobalEnabled(true)).ok,false);await assert.rejects(f.actions.getHolidayAdminData(),/Denied/);
  } finally {await f.db.close();}
});
test('durable occasion/year/address slots survive repeat queueing and edits; acceptance never resends',async()=>{
  const f=await fixture();try {
    await f.owner('owner@example.test','one');await f.owner('owner@example.test','two');
    const c=await f.campaign();await f.actions.setHolidayGlobalEnabled(true);
    assert.equal((await store.enqueueHolidayNotices(f.q,10)).length,1);assert.equal((await store.enqueueHolidayNotices(f.q,10)).length,0);
    const edit={...f.input(),id:c.id,revision:c.revision,message:'Hello {{businessName}},\n\nEdited greeting.'};
    assert.equal((await f.actions.saveHolidayCampaign(edit)).ok,true);
    const changed=(await f.q('SELECT * FROM holiday_campaigns'))[0];assert.equal(changed.status,'DRAFT');assert.equal(changed.enabled,false);
    assert.equal((await f.actions.saveHolidayCampaign(edit)).ok,false);
    await f.q("UPDATE holiday_campaigns SET enabled=true,status='APPROVED',approved_by=$2,approved_at=now() WHERE id=$1",[c.id,f.a.id]);
    assert.equal((await store.enqueueHolidayNotices(f.q,10)).length,1);
    const n=(await f.q('SELECT * FROM distribution_program_notices WHERE holiday_campaign_id=$1',[c.id]))[0];assert.match(n.detail,/Edited greeting/);assert.equal(n.holiday_revision,2);
    let sent=0;const result=await delivery.deliverHolidayNotice(f.q,n,async p=>{sent++;assert.equal(p.category,'seasonal');assert.equal(p.key,'holiday-notice-'+n.id);return{ok:true,providerId:'provider-fixture'};});
    assert.equal(result.accepted,true);assert.equal(sent,1);
    assert.equal((await store.enqueueHolidayNotices(f.q,10)).length,0);
    assert.equal((await delivery.deliverHolidayNotice(f.q,n,async()=>{throw Error('Duplicate send');})).accepted,false);
    assert.equal((await f.q('SELECT send_state FROM distribution_program_notices WHERE id=$1',[n.id]))[0].send_state,'ACCEPTED');
  } finally {await f.db.close();}
});
test('future and stale days never send; opt-out, pause and approval revocation suppress pending mail',async()=>{
  const f=await fixture();try{
    await f.owner('owner@example.test','one');await f.actions.setHolidayGlobalEnabled(true);
    const future=(await f.q("SELECT ((now() AT TIME ZONE 'Africa/Lagos')::date+1)::text AS date_value"))[0].date_value;
    const past=(await f.q("SELECT ((now() AT TIME ZONE 'Africa/Lagos')::date-14)::text AS date_value"))[0].date_value;
    await f.campaign('future-day',future);await f.campaign('past-day',past);
    assert.equal((await store.enqueueHolidayNotices(f.q,10)).length,0);
    for(const [key,change,reason] of [
      ['optout-day',()=>f.q("UPDATE email_preferences SET seasonal_opt_in=false"),'CONSENT_OR_ACCOUNT_INELIGIBLE'],
      ['paused-day',id=>f.q("UPDATE holiday_campaigns SET enabled=false,status='PAUSED' WHERE id=$1",[id]),'CAMPAIGN_NOT_APPROVED'],
      ['revoked-day',()=>f.q("UPDATE admin_users SET disabled_at=now() WHERE id=$1",[f.a.id]),'CAMPAIGN_NOT_APPROVED']]){
      await f.q('UPDATE email_preferences SET seasonal_opt_in=true');
      const c=await f.campaign(key);await store.enqueueHolidayNotices(f.q,10);
      const n=(await f.q('SELECT * FROM distribution_program_notices WHERE holiday_campaign_id=$1',[c.id]))[0];await change(c.id);
      await delivery.deliverHolidayNotice(f.q,n,async()=>{throw Error('Must not submit');});
      const row=(await f.q('SELECT * FROM distribution_program_notices WHERE id=$1',[n.id]))[0];assert.ok(row.suppressed_at);assert.equal(row.last_error,reason);
      assert.equal((await f.q('SELECT provider_state FROM email_send_history WHERE attempt_key=$1',['holiday-notice-'+n.id]))[0].provider_state,'SUPPRESSED');
    }
  }finally{await f.db.close();}
});
test('provider accepted, explicit rejection, transport ambiguity and crash recovery remain distinct',async()=>{
  const f=await fixture();const old=process.env.RESEND_API_KEY;process.env.RESEND_API_KEY='fixture-never-network';
  try{
    await f.owner('owner@example.test','one');await f.actions.setHolidayGlobalEnabled(true);
    const history=load('../src/lib/mail/history.ts',{'server-only':{},'@/lib/custom/service':{query:f.q}});
    let response={data:{id:'accepted-fixture'},error:null},sent=[];
    const email=load('../src/lib/email.ts',{
      '@/lib/invoicing/policy':{businessInvoiceSender:()=>''},'@/lib/mail/invitation-date':{invitationExpiry:()=>''},'@/lib/mail/provider-outcome':{uncertainProviderRejection},'@/lib/mail/history':history,'@/lib/mail/addresses':addresses,'@/lib/mail/service':{currentBranding:async()=>layout.DEFAULT_BRANDING,brandEmail:async(to,title,html,text)=>({html,text,permitted:true,delivery:{from:'notifications@mail.jktl.com.ng'},preferencesUrl:'https://example.test/preferences'})},'@/lib/mail/layout':layout,resend:{Resend:class{emails={send:async(p,options)=>{sent.push({p,options});if(response instanceof Error)throw response;return response;}};}},'@/lib/format':{formatKobo:()=>'',formatShortDate:()=>'',formatTime:()=>''},
    });
    for(const [key,result,state] of [['accepted-day',{data:{id:'provider-accepted'},error:null},'ACCEPTED'],['rejected-day',{data:null,error:{name:'validation_error',message:'Rejected',statusCode:422}},'FAILED'],['unknown-day',new Error('socket closed after write'),'UNKNOWN']]){
      response=result;const c=await f.campaign(key);await store.enqueueHolidayNotices(f.q,10);const n=(await f.q('SELECT * FROM distribution_program_notices WHERE holiday_campaign_id=$1',[c.id]))[0];
      await delivery.deliverHolidayNotice(f.q,n,email.sendAdminComposedEmail);
      assert.equal((await f.q('SELECT send_state FROM distribution_program_notices WHERE id=$1',[n.id]))[0].send_state,state);
      assert.equal((await f.q('SELECT provider_state FROM email_send_history WHERE attempt_key=$1',['holiday-notice-'+n.id]))[0].provider_state,state);
      assert.equal((await store.enqueueHolidayNotices(f.q,10)).length,0);
    }
    assert.equal(sent.length,3);assert.ok(sent.every(x=>x.options.idempotencyKey.startsWith('holiday-notice-')&&x.p.headers['List-Unsubscribe']));
    const c=await f.campaign('crash-day');await store.enqueueHolidayNotices(f.q,10);const n=(await f.q('SELECT * FROM distribution_program_notices WHERE holiday_campaign_id=$1',[c.id]))[0];
    await f.q("UPDATE distribution_program_notices SET send_state='SUBMITTING',lease_until=now()-interval '1 minute' WHERE id=$1",[n.id]);
    await delivery.recoverHolidaySubmissions(f.q);assert.equal((await f.q('SELECT send_state FROM distribution_program_notices WHERE id=$1',[n.id]))[0].send_state,'UNKNOWN');
    assert.equal((await store.enqueueHolidayNotices(f.q,10)).length,0);
  }finally{if(old===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=old;await f.db.close();}
});
test('admin previews escape content, exclude all adverts, and tests target the authenticated administrator only',async()=>{
  const f=await fixture();try{
    await f.owner('owner@example.test','one');
    const c=await f.campaign();
    const preview=await f.actions.previewHolidayCampaign({...f.input(),message:'Hello {{businessName}},\n\n<script>alert(1)</script>'});
    assert.match(preview.html,/&lt;script&gt;/);assert.doesNotMatch(preview.html,/<script>|Explore More from JKTL/);assert.match(preview.text,/Sample business/);
    assert.equal((await f.actions.sendHolidayTest(c.id,'customer@example.test')).ok,true);assert.equal(f.tests.length,1);assert.equal(f.tests[0][0],'admin@example.test');
    const selected=layout.selectPromotions([{id:'ad',productId:'domains',url:'https://jktl.com.ng/domains',enabled:true,categories:['seasonal'],title:'Upgrade',description:'Ad',priority:1}],{...layout.DEFAULT_BRANDING,postalAddress:'Configured'},'seasonal',{consented:true});assert.deepEqual(selected,[]);
    const mail=layout.mailLayout({title:'Greeting',bodyHtml:'<p>Thanks</p>',text:'Thanks',category:'seasonal',promotions:[{id:'ad',productId:'domains',url:'https://jktl.com.ng/domains',enabled:true,title:'Upgrade',description:'Ad',priority:1,categories:['seasonal']}]});assert.doesNotMatch(mail.html+mail.text,/Upgrade|Explore More/);
  }finally{await f.db.close();}
});
test('existing queue dispatches all 21 owners with available budget, isolates programme work, and visibly expires deferred rows',async()=>{
  const f=await fixture();const old=process.env.RESEND_API_KEY;process.env.RESEND_API_KEY='fixture-never-network';
  try {
    for(let i=0;i<21;i++) await f.owner(`owner${i}@example.test`,`batch-${i}`);
    const c=await f.campaign();await f.actions.setHolidayGlobalEnabled(true);
    let accepted=0;
    const notifications=load('../src/lib/distribution/notifications.ts',{'./push':{flushProgrammePush:async()=>{throw Error('Holiday must not consume push work');}},'server-only':{},'@/lib/custom/service':{query:f.q},'@/lib/mail/composed-delivery':{recoverComposedSubmissions:async()=>{},deliverComposedNotice:async()=>{throw Error('Other workloads are isolated');}},'@/lib/email':{sendAdminComposedEmail:async()=>{accepted++;return{ok:true,providerId:'fixture-'+accepted};},sendPartnerNoticeEmail:async()=>{throw Error('No programme send');}},'@/lib/holidays/delivery':delivery});
    const service=load('../src/lib/holidays/service.ts',{'server-only':{},'@/lib/custom/service':{query:f.q},'@/lib/distribution/notifications':notifications,'./store':store,'./delivery':delivery});
    const result=await service.runHolidayGreetings();
    assert.equal(result.queued,21);assert.equal(result.delivered,21);assert.equal(accepted,21);
    await service.runHolidayGreetings();assert.equal(accepted,21);
    await assert.rejects(service.runHolidayGreetings(20000,51),/Invalid holiday batch/);
    await assert.rejects(service.runHolidayGreetings(-1),/Invalid holiday batch/);
    await f.owner('deferred@example.test','deferred');assert.equal((await store.enqueueHolidayNotices(f.q,50)).length,1);
    await notifications.flushProgramNotices({holidayOnly:true,budgetMs:0,limit:50});assert.equal(accepted,21);
    let data=await f.actions.getHolidayAdminData();assert.equal(data.campaigns[0].counts.queued,1);assert.equal(data.campaigns[0].counts.accepted,21);
    await f.q("UPDATE holiday_campaigns SET send_date=(now() AT TIME ZONE 'Africa/Lagos')::date-1 WHERE id=$1",[c.id]);
    await service.runHolidayGreetings(0,50);data=await f.actions.getHolidayAdminData();
    assert.equal(accepted,21);assert.equal(data.campaigns[0].counts.queued,0);assert.equal(data.campaigns[0].counts.suppressed,1);
    assert.ok(data.recentResults.some(r=>r.detail==='HOLIDAY_WINDOW_EXPIRED'&&r.state==='SUPPRESSED'));
  }finally{if(old===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=old;await f.db.close();}
});
test('customer seasonal opt-in is explicit and separate; token unsubscribe removes both optional consents',async()=>{
  const f=await fixture();try {
    const owner=await f.owner('owner@example.test','one',{opt:false});
    const preferences=load('../src/lib/actions/mail-preferences-actions.ts',{'@/lib/session':{requireSession:async()=>({userId:owner.userId})},'@/lib/custom/service':{query:f.q},'next/navigation':{redirect:()=>{}},'next/cache':{revalidatePath:()=>{}}});
    const form=new FormData();form.set('seasonal','on');await preferences.saveMyMailPreferencesAction(form);
    let p=(await f.q("SELECT * FROM email_preferences WHERE email='owner@example.test'"))[0];assert.equal(p.seasonal_opt_in,true);assert.equal(p.marketing_opt_in,false);assert.equal(p.marketing_suppressed,false);assert.ok(p.seasonal_consent_at);
    assert.equal((await store.holidayEligibility(f.q)).eligible,1);
    await f.q("UPDATE email_branding SET settings=jsonb_build_object('postalAddress','Fixture configured office')");
    let advertLookups=0;
    const adverts={listPromotions:async()=>{advertLookups++;return[{id:'fixture-ad',productId:'domains',url:'https://jktl.com.ng/domains',enabled:true,categories:['service','marketing','seasonal'],title:'Fixture promotion',description:'Optional product promotion',priority:1}];},promotionRows:rows=>rows};
    const serviceMail=load('../src/lib/mail/service.ts',{'server-only':{},'./promotions':adverts,'./addresses':addresses,'@/lib/custom/service':{query:f.q},'./layout':layout});
    const service=await serviceMail.brandEmail('owner@example.test','Service','<p>Account</p>','Account',{category:'service'});assert.equal(service.permitted,true);assert.doesNotMatch(service.html+service.text,/Fixture promotion|Explore More/);
    const seasonal=await serviceMail.brandEmail('owner@example.test','Greeting','<p>Thanks</p>','Thanks',{category:'seasonal'});assert.equal(seasonal.permitted,true);assert.doesNotMatch(seasonal.html+seasonal.text,/Fixture promotion|Explore More/);
    assert.equal((await serviceMail.brandEmail('owner@example.test','Promotion','<p>Promotion</p>','Promotion',{category:'marketing'})).permitted,false);
    assert.equal((await serviceMail.brandEmail('owner@example.test','Promotion','<p>Promotion</p>','Promotion',{category:'marketing',outreachAuthorized:true})).permitted,false,'Authorised outreach must respect an explicit product-promotion opt-out');
    assert.equal(advertLookups,0,'Explicit marketing-off must skip the promotion catalogue entirely');
    const unsub=new FormData();unsub.set('token',p.preference_token);await preferences.unsubscribeMailAction(unsub);
    p=(await f.q("SELECT * FROM email_preferences WHERE email='owner@example.test'"))[0];assert.equal(p.seasonal_opt_in,false);assert.equal(p.marketing_opt_in,false);assert.equal(p.marketing_suppressed,true);assert.equal(p.seasonal_consent_at,null);
    const marketingOnly=new FormData();marketingOnly.set('marketing','on');await preferences.saveMyMailPreferencesAction(marketingOnly);
    p=(await f.q("SELECT * FROM email_preferences WHERE email='owner@example.test'"))[0];assert.equal(p.marketing_opt_in,true);assert.equal(p.seasonal_opt_in,false);assert.equal(p.marketing_suppressed,false);
    assert.equal((await store.holidayEligibility(f.q)).eligible,0);
    assert.equal((await serviceMail.brandEmail('owner@example.test','Promotion','<p>Promotion</p>','Promotion',{category:'marketing',suppressPromotions:true})).permitted,true);
    assert.equal((await serviceMail.brandEmail('owner@example.test','Greeting','<p>Thanks</p>','Thanks',{category:'seasonal'})).permitted,false);
    await preferences.saveMyMailPreferencesAction(new FormData());assert.equal((await store.holidayEligibility(f.q)).eligible,0);
    const branding=load('../src/lib/mail/service.ts',{'server-only':{},'./promotions':{listPromotions:async()=>{throw Error('Seasonal greetings must skip advertisements');}},'./addresses':addresses,'@/lib/custom/service':{query:f.q},'./layout':layout});
    assert.equal((await branding.brandEmail('new@example.test','Greeting','<p>Thanks</p>','Thanks',{category:'seasonal'})).permitted,false);
    assert.equal((await f.q("SELECT seasonal_opt_in FROM email_preferences WHERE email='new@example.test'"))[0].seasonal_opt_in,false);
    await f.q("UPDATE email_preferences SET seasonal_opt_in=true,marketing_suppressed=false WHERE email='owner@example.test'");
    const permitted=await branding.brandEmail('owner@example.test','Greeting','<p>Thanks</p>','Thanks',{category:'seasonal'});assert.equal(permitted.permitted,true);assert.doesNotMatch(permitted.html,/Explore More/);
    await f.q("UPDATE email_preferences SET marketing_suppressed=true WHERE email='owner@example.test'");
    assert.equal((await branding.brandEmail('owner@example.test','Greeting','<p>Thanks</p>','Thanks',{category:'seasonal'})).permitted,false);
    const unavailable=load('../src/lib/mail/service.ts',{'server-only':{},'./promotions':adverts,'./addresses':addresses,'@/lib/custom/service':{query:async(sql,args)=>{if(sql.includes('INSERT INTO email_preferences'))throw Error('Fixture preference lookup unavailable');return f.q(sql,args);}},'./layout':layout});
    for(const category of ['marketing','seasonal'])assert.equal((await unavailable.brandEmail('owner@example.test','Optional','<p>Optional</p>','Optional',{category})).permitted,false,'Optional email fails closed when consent cannot be read');
    const essential=await unavailable.brandEmail('owner@example.test','Service','<p>Account</p>','Account',{category:'service'});assert.equal(essential.permitted,true);assert.doesNotMatch(essential.html+essential.text,/Fixture promotion|Explore More/);
    assert.equal(advertLookups,0);
  }finally{await f.db.close();}
});
