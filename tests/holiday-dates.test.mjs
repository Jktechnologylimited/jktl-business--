// Regression fixtures use disposable PostgreSQL, parser objects and mocked reads only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,readdirSync} from 'node:fs';
import ts from 'typescript';
import {PGlite} from '@electric-sql/pglite';
import {types} from '@neondatabase/serverless';
import * as model from '../src/lib/holidays/model.ts';

function load(file,deps={}) {
  const m={exports:{}};
  const source=ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require','module','exports',source)(name=>{
    assert.ok(Object.hasOwn(deps,name),'Unexpected dependency: '+name);
    return deps[name];
  },m,m.exports);
  return m.exports;
}
const store=load('../src/lib/holidays/store.ts',{'./model':model});
const parseDate=types.getTypeParser(1082,'text');
const campaignId='00000000-0000-0000-0000-000000000002';
const adminId='00000000-0000-0000-0000-000000000001';
const row=(send_date,extra={})=>Object.freeze({id:campaignId,occasion_key:'easter',name:'Easter Sunday',kind:'easter',calendar_year:2028,send_date,send_time:'08:00:00',date_verified:true,subject:'Warm wishes',message:'Hello {{businessName}}, warm wishes.',enabled:true,status:'APPROVED',revision:17,approved_by:adminId,approved_at:new Date('2028-01-01T10:00:00Z'),queued:2,accepted:3,failed:4,unknown:5,suppressed:6,...extra});
const unexpected=()=>{throw Error('A read fixture must not mutate state or contact an email provider.');};
function actions(query) {
  return load('../src/lib/actions/holiday-actions.ts',{
    '@/lib/admin-session':{requireAdminCapability:async capability=>{assert.equal(capability,'manage_communications');return{id:adminId,email:'admin@example.test'};}},
    '@/lib/custom/service':{query},'next/cache':{revalidatePath:unexpected},'@/lib/support/service':{rate:unexpected},
    '@/lib/email':{sendMailPreview:unexpected},'@/lib/mail/service':{currentBranding:unexpected},
    '@/lib/mail/layout':{mailLayout:unexpected},'@/lib/mail/addresses':{mailAddress:unexpected},
    '@/lib/holidays/store':store,'@/lib/holidays/render':{holidayBody:unexpected},'@/lib/holidays/model':model,
  });
}

test('the former Neon DATE to String.slice to date formatter chain reproduces the production RangeError',()=>{
  for(const date of ['2026-12-25','2027-01-01']) {
    const parsed=parseDate(date);
    assert.ok(parsed instanceof Date,'Use the installed Neon PostgreSQL DATE parser, not a hand-built string fixture.');
    const oldSendDate=parsed?String(parsed).slice(0,10):'';
    assert.doesNotMatch(oldSendDate,/^\d{4}-\d{2}-\d{2}$/);
    assert.throws(()=>new Intl.DateTimeFormat('en-NG',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Lagos'}).format(new Date(`${oldSendDate}T12:00:00+01:00`)),RangeError);
    assert.equal(model.canonicalHolidayDate(parsed),date);
    assert.equal(store.campaignRow(row(parsed)).sendDate,date);
    assert.equal(model.formatHolidayDate(parsed),model.formatHolidayDate(date));
    assert.notEqual(model.formatHolidayDate(parsed),'Date not confirmed');
  }
});

test('canonical dates and campaign rows preserve calendar values while rejecting malformed and impossible dates',()=>{
  const fixtures=[
    ['Neon leap day',parseDate('2028-02-29'),'2028-02-29'],
    ['calendar string','2028-12-25','2028-12-25'],
    ['ISO timestamp','2028-04-16T23:30:00.000Z','2028-04-16'],
    ['positive offset crossing UTC day','2028-04-16T00:15:00+14:00','2028-04-16'],
    ['negative offset crossing UTC day','2028-04-16T23:45:00-12:00','2028-04-16'],
    ['timestamp without seconds','2028-04-16T08:00+01:00','2028-04-16'],
    ['null',null,''],['undefined',undefined,''],['empty','',''],['invalid Date',new Date(NaN),''],
    ['unparseable string','not-a-date',''],['old sliced Date','Fri Dec 25',''],['wrong padding','2028-2-09',''],
    ['non-leap February','2027-02-29',''],['impossible February','2028-02-30',''],['impossible month','2028-13-01',''],
    ['zero day','2028-01-00',''],['zero year','0000-01-01',''],['impossible ISO day','2028-04-31T08:00:00Z',''],
    ['invalid hour','2028-04-16T25:00:00Z',''],['invalid offset','2028-04-16T08:00:00+25:00',''],
    ['number',20280416,''],['boolean',false,''],['object',{toString:unexpected},''],
  ];
  for(const [name,value,expected] of fixtures) {
    const input=row(value),time=value instanceof Date?value.getTime():undefined;
    assert.equal(model.canonicalHolidayDate(value),expected,name);
    const actual=store.campaignRow(input,11);
    assert.equal(actual.sendDate,expected,name);
    assert.equal(actual.revision,17,name);
    assert.equal(actual.status,'APPROVED',name);
    assert.equal(actual.enabled,true,name);
    assert.equal(actual.subject,input.subject,name);
    assert.equal(actual.message,input.message,name);
    assert.deepEqual(actual.counts,{eligible:11,queued:2,accepted:3,failed:4,unknown:5,suppressed:6},name);
    assert.equal(model.formatHolidayDate(value),expected?model.formatHolidayDate(expected):'Date not confirmed',name);
    if(value instanceof Date) assert.ok(Object.is(value.getTime(),time),'Parser Date must not be mutated: '+name);
  }
  assert.equal(store.campaignRow(row(parseDate('2028-12-24'),{canonical_send_date:'2028-12-25'})).sendDate,'2028-12-25','The query projection takes precedence over a driver Date.');
  for(const canonical_send_date of [null,undefined,'2028-02-30',new Date(NaN)]) {
    assert.equal(store.campaignRow(row(parseDate('2028-12-25'),{canonical_send_date})).sendDate,'','An invalid projected value must not silently fall back to another date.');
  }
});

for(const timezone of ['UTC','America/Los_Angeles','Asia/Tokyo','Pacific/Kiritimati']) {
  test('Neon DATE local calendar fallback is stable in '+timezone,async()=>{
    const script=`
      import {types} from '@neondatabase/serverless';
      import * as model from ${JSON.stringify(new URL('../src/lib/holidays/model.ts',import.meta.url).href)};
      const parse=types.getTypeParser(1082,'text');
      console.log(JSON.stringify({
        timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
        dates:['2028-01-01','2028-02-29','2028-04-16','2028-12-25'].map(value=>{
          const date=parse(value);
          return {value,isDate:date instanceof Date,hour:date.getHours(),offset:date.getTimezoneOffset(),utc:date.toISOString().slice(0,10),canonical:model.canonicalHolidayDate(date),label:model.formatHolidayDate(date)};
        }),
        positive:model.canonicalHolidayDate('2028-04-16T00:15:00+14:00'),
        negative:model.canonicalHolidayDate('2028-04-16T23:45:00-12:00')
      }));`;
    const {stdout}=await promisify(execFile)(process.execPath,['--input-type=module','-e',script],{cwd:new URL('..',import.meta.url),env:{...process.env,TZ:timezone},timeout:15000});
    const result=JSON.parse(stdout);
    assert.equal(result.timezone,timezone);
    for(const value of result.dates) {
      assert.equal(value.isDate,true);
      assert.equal(value.hour,0,'The Neon DATE parser constructs local midnight.');
      assert.equal(value.canonical,value.value);
      assert.equal(value.label,model.formatHolidayDate(value.value));
      if(timezone==='Asia/Tokyo'||timezone==='Pacific/Kiritimati') {
        assert.ok(value.offset<0);
        assert.notEqual(value.utc,value.value,'UTC slicing would lose the PostgreSQL calendar day.');
      } else assert.equal(value.utc,value.value);
    }
    assert.equal(result.positive,'2028-04-16');
    assert.equal(result.negative,'2028-04-16');
  });
}

test('PostgreSQL DATE text projection and saved/empty admin reads preserve approvals, revisions and history',async()=>{
  const db=new PGlite();
  try {
    for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(name=>name.endsWith('.sql')).sort()) {
      await db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8').replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/g,''));
    }
    let projectedReads=0;
    const query=async(sql,params=[])=>{
      assert.match(sql,/^\s*(SELECT\b|WITH owners\b)/i,'Admin rendering must use read queries only.');
      const result=await db.query(sql,params);
      if(sql.includes('FROM holiday_campaigns c LEFT JOIN LATERAL')) {
        projectedReads++;
        assert.match(sql,/\bc\.send_date::text\s+AS\s+canonical_send_date\b/i);
        assert.equal(result.fields.find(field=>field.name==='canonical_send_date')?.dataTypeID,25,'PostgreSQL must actually return text.');
        for(const item of result.rows) {
          assert.equal(item.send_date===null||item.send_date instanceof Date,true);
          assert.equal(item.canonical_send_date===null||typeof item.canonical_send_date==='string',true);
        }
      }
      return result.rows;
    };
    const read=actions(query);
    const empty=await read.getHolidayAdminData();
    assert.equal(empty.installed,true);
    assert.equal(empty.enabled,false);
    assert.deepEqual(empty.campaigns,[]);
    assert.deepEqual(empty.recentResults,[]);
    await db.query("INSERT INTO admin_users(id,name,email,password_hash,role) VALUES($1,'Fixture administrator','admin@example.test','fixture','owner')",[adminId]);
    await db.query("INSERT INTO holiday_campaigns(id,occasion_key,name,kind,calendar_year,send_date,subject,message,enabled,status,revision,approved_by,approved_at) VALUES($1,'easter','Easter Sunday','easter',2028,'2028-04-16','Warm wishes','Saved greeting',true,'APPROVED',17,$2,'2028-01-01T10:00:00Z')",[campaignId,adminId]);
    await db.query("INSERT INTO holiday_campaigns(occasion_key,name,kind,calendar_year,send_date,subject,message,revision) VALUES('christmas','Christmas Day','fixed',2028,'2028-12-25','Christmas wishes','Saved Christmas greeting',7),('eid-al-fitr','Eid al-Fitr','verified',2028,NULL,'Eid wishes','Saved unverified greeting',3)");
    await db.query("INSERT INTO holiday_campaign_audit(campaign_id,actor_id,event) VALUES($1,$2,'EXPLICIT_CUSTOMER_SEND_APPROVED')",[campaignId,adminId]);
    for(const [index,state] of ['QUEUED','ACCEPTED','FAILED','UNKNOWN','QUEUED'].entries()) {
      await db.query("INSERT INTO distribution_program_notices(event_key,subject,detail,path,recipient_email,category,holiday_campaign_id,holiday_occasion_key,holiday_year,holiday_revision,send_state,suppressed_at,created_at) VALUES($1,'Warm wishes','Saved greeting','/business/email-preferences',$2,'seasonal',$3,'easter',2028,17,$4,$5,'2028-04-16T07:00:00Z')",['date-regression-'+index,`owner${index}@example.test`,campaignId,state,index===4?'2028-04-16T07:30:00Z':null]);
    }
    await db.query("INSERT INTO email_send_history(attempt_key,recipient,subject,category,provider_state,provider_message_id) VALUES('date-regression-accepted','owner1@example.test','Warm wishes','seasonal','ACCEPTED','fixture-provider-message')");
    const snapshot=async()=>Promise.all(['holiday_campaigns','holiday_greeting_settings','holiday_campaign_audit','distribution_program_notices','email_send_history'].map(async table=>({table,rows:(await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows})));
    const before=await snapshot();
    const campaigns=await store.listHolidayCampaigns(query,11);
    assert.deepEqual(campaigns.map(campaign=>campaign.sendDate),['2028-04-16','2028-12-25','']);
    assert.deepEqual(campaigns[0].counts,{eligible:11,queued:1,accepted:1,failed:1,unknown:1,suppressed:1});
    assert.equal(campaigns[0].status,'APPROVED');
    assert.equal(campaigns[0].enabled,true);
    assert.equal(campaigns[0].revision,17);
    const saved=await read.getHolidayAdminData();
    assert.equal(saved.installed,true);
    assert.deepEqual(saved.campaigns.map(campaign=>campaign.sendDate),['2028-04-16','2028-12-25','']);
    assert.deepEqual(saved.campaigns.map(campaign=>campaign.revision),[17,7,3]);
    assert.equal(saved.recentResults.length,5);
    assert.ok(saved.recentResults.every(result=>result.updatedAt==='2028-04-16T07:00:00.000Z'&&result.recipient.includes('***@')));
    assert.ok(saved.recentResults.some(result=>result.state==='SUPPRESSED'));
    assert.equal(projectedReads,3,'Both admin reads and the direct list must execute the projection.');
    assert.deepEqual(await snapshot(),before,'Rendering must leave dates, approvals, revision numbers, audit rows and provider history unchanged.');
  } finally {await db.close();}
});

test('admin history serializes instants safely and tolerates corrupt timestamps without changing saved campaign state',async()=>{
  const timestamps=[new Date('2028-04-16T07:00:00Z'),'2028-04-16T00:15:00+14:00',new Date(NaN),null,'not-a-timestamp','2028-02-30T08:00:00Z'];
  const expected=['2028-04-16T07:00:00.000Z','2028-04-15T10:15:00.000Z','','','',''];
  const campaign=row(parseDate('2028-04-16'),{canonical_send_date:'2028-04-16'});
  const history=timestamps.map((occurred_at,index)=>Object.freeze({id:index+1,holiday_campaign_id:campaignId,recipient_email:'owner@example.test',state:'ACCEPTED',occurred_at,last_error:null}));
  const queries=[];
  const query=async(sql)=>{
    queries.push(sql);
    assert.match(sql,/^\s*(SELECT\b|WITH owners\b)/i);
    if(sql.includes('to_regclass')) return[{present:'holiday_campaigns'}];
    if(sql.startsWith('WITH owners')) return[{eligible:11,not_opted_in:2,suppressed:3,ineligible:4,deduplicated:5}];
    if(sql.includes('FROM holiday_campaigns c LEFT JOIN LATERAL')) return[campaign];
    if(sql.includes('FROM holiday_greeting_settings')) return[{enabled:false}];
    if(sql.includes('COALESCE(delivered_at,submitted_at,created_at)')) return history;
    assert.fail('Unexpected read query: '+sql);
  };
  const data=await actions(query).getHolidayAdminData();
  assert.equal(queries.length,5);
  assert.deepEqual(data.recentResults.map(result=>result.updatedAt),expected);
  assert.equal(data.campaigns[0].sendDate,'2028-04-16');
  assert.equal(data.campaigns[0].status,'APPROVED');
  assert.equal(data.campaigns[0].enabled,true);
  assert.equal(data.campaigns[0].revision,17);
  assert.equal(campaign.approved_by,adminId);
  assert.equal(campaign.approved_at.toISOString(),'2028-01-01T10:00:00.000Z');
  for(const [index,value] of timestamps.entries()) {
    assert.equal(model.serializeHolidayTimestamp(value),expected[index]);
    assert.equal(model.formatHolidayTimestamp(value),expected[index]?model.formatHolidayTimestamp(expected[index]):'Date unavailable');
  }
});
