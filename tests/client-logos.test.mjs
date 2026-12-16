import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import sharp from 'sharp';
import {PGlite} from '@electric-sql/pglite';
import {load} from './fixtures/lifecycle-db.mjs';
import * as templates from '../src/lib/website-templates.ts';
import * as subdomain from '../src/lib/subdomain.ts';
const allocation=load('src/lib/subdomain-allocation.ts',{'server-only':{},'@/lib/subdomain':subdomain});

const policy=load('src/lib/client-websites/logo-policy.ts');
const images=load('src/lib/client-websites/logo.ts',{'server-only':{},'./logo-policy':policy});
const assets=load('src/lib/client-websites/logo-store.ts',{'server-only':{}});
const model=load('src/lib/client-websites/model.ts',{'@/lib/website-templates':templates,'@/lib/subdomain':subdomain});
const drafts=load('src/lib/client-websites/store.ts',{'./model':model,'@/lib/website-templates':templates});
const claim=load('src/lib/client-websites/claim.ts',{'./model':model,'@/lib/subdomain':subdomain,'@/lib/subdomain-allocation':allocation});
const png=await sharp({create:{width:1600,height:400,channels:4,background:{r:20,g:70,b:120,alpha:0.5}}}).png().toBuffer();
const file=()=>new File([png],'client-logo.png',{type:'image/png'});
const hash=value=>createHash('sha256').update(value).digest('hex');

async function fixture(complete=false){
  const db=new PGlite(),owner=randomUUID(),other=randomUUID(),support=randomUUID();
  if(complete){
    for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(name=>name.endsWith('.sql')).sort())
      await db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8').replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/g,''));
    await db.query(`INSERT INTO admin_users(id,name,email,password_hash,role) VALUES($1,'Owner','logo-owner@example.test','test','owner'),($2,'Other owner','other-logo@example.test','test','owner'),($3,'Support','logo-support@example.test','test','support')`,[owner,other,support]);
  }else{
    await db.exec('CREATE TABLE admin_users(id uuid PRIMARY KEY,role text,disabled_at timestamptz,staff_revoked_at timestamptz); CREATE TABLE distribution_audit(actor_id text,event text,detail jsonb,created_at timestamptz DEFAULT now());');
    await db.query(`INSERT INTO admin_users(id,role) VALUES($1,'owner'),($2,'owner'),($3,'support')`,[owner,other,support]);
  }
  const migration=readFileSync(new URL('../migrations/085_client_website_logos.sql',import.meta.url),'utf8');
  await db.exec(migration);await db.exec(migration);
  const q=async(text,params=[]) => (await db.query(text,params)).rows;
  let authorized=true,limited=false,rateCalls=0;
  const actions=load('src/lib/actions/client-logo-actions.ts',{
    '@/lib/admin-session':{requireAdminCapability:async capability=>{assert.equal(capability,'manage_client_websites');if(!authorized)throw Error('Denied');return{id:owner};}},
    '@/lib/db/client':{getSql:()=>({query:q})},
    '@/lib/security/auth-rate-limit':{authRateLimit:async(id,key,limit,seconds)=>{rateCalls++;assert.equal(id,owner);assert.equal(key,'client-logo-upload');assert.equal(limit,20);assert.equal(seconds,3600);if(limited)throw Error('Too many requests. Try later.');}},
    '@/lib/client-websites/logo':images,'@/lib/client-websites/logo-store':assets,
  });
  const route=load('src/app/api/client-websites/logos/[id]/route.ts',{'@/lib/custom/service':{query:q},'@/lib/client-websites/logo-store':assets});
  return{db,q,owner,other,support,actions,route,deny:()=>{authorized=false;},limit:()=>{limited=true;},rateCalls:()=>rateCalls};
}

test('logo processing preserves the whole wide transparent image, bounds dimensions and emits safe raster bytes',async()=>{
  const result=await images.normalizeClientLogo(file()),metadata=await sharp(result.bytes).metadata();
  assert.equal(metadata.format,'png');assert.equal(metadata.width,512);assert.equal(metadata.height,128);assert.equal(metadata.hasAlpha,true);
  assert.equal(metadata.exif,undefined);assert.equal(metadata.xmp,undefined);
  assert.ok(result.bytes.length<=policy.CLIENT_LOGO_MAX_STORED);
  assert.equal(result.digest,hash(result.bytes));
  for(const [format,mime] of [['jpeg','image/jpeg'],['webp','image/webp']]){
    const input=await sharp(png)[format]().toBuffer();
    const normalized=await images.normalizeClientLogo(new File([input],'logo.'+format,{type:mime}));
    assert.equal((await sharp(normalized.bytes).metadata()).format,'png');
  }
  for(const invalid of [null,'logo.png',new File(['<svg onload="alert(1)"></svg>'],'logo.svg',{type:'image/svg+xml'}),new File([png],'mismatch.jpg',{type:'image/jpeg'}),new File([Buffer.alloc(30)],'bad.png',{type:'image/png'}),new File([Buffer.alloc(policy.CLIENT_LOGO_MAX_INPUT+1)],'large.png',{type:'image/png'})])
    await assert.rejects(()=>images.normalizeClientLogo(invalid),/Choose/);
  let decoderCalls=0;
  const guarded=load('src/lib/client-websites/logo.ts',{'server-only':{},'./logo-policy':policy,sharp:()=>{decoderCalls++;throw Error('Decoder must not receive disguised SVG');}});
  await assert.rejects(()=>guarded.normalizeClientLogo(new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'],'disguised.png',{type:'image/png'})),/Choose a valid/);
  assert.equal(decoderCalls,0);
});

test('only active platform owners can store logos; identical uploads deduplicate without altering immutable image bytes',async()=>{
  const f=await fixture();
  try{
    const image=await images.normalizeClientLogo(file()),id=await assets.saveClientLogo(f.q,f.owner,image);
    assert.equal(await assets.saveClientLogo(f.q,f.owner,image),id);
    const otherId=await assets.saveClientLogo(f.q,f.other,image);assert.notEqual(otherId,id);
    await assert.rejects(()=>assets.saveClientLogo(f.q,f.support,image),/Only the platform owner/);
    await f.q('UPDATE admin_users SET disabled_at=now() WHERE id=$1',[f.owner]);
    await assert.rejects(()=>assets.saveClientLogo(f.q,f.owner,image),/Only the platform owner/);
    // A handed-over website must retain its public logo when its preparer leaves.
    assert.deepEqual(Buffer.from(await assets.readClientLogo(f.q,id)),image.bytes);
    await f.q('DELETE FROM admin_users WHERE id=$1',[f.owner]);
    assert.deepEqual(Buffer.from(await assets.readClientLogo(f.q,id)),image.bytes);
    assert.equal((await f.q('SELECT count(*)::int n FROM client_website_logos'))[0].n,2);
  }finally{await f.db.close();}
});

test('upload actions enforce authorization and rate limits before storage; public responses contain only cached, nosniff image bytes',async()=>{
  const f=await fixture();
  try{
    const data=new FormData();data.set('file',file());
    const result=await f.actions.uploadClientLogoAction(data);assert.equal(result.ok,true);
    const id=new URL(result.url).pathname.split('/').at(-1);
    const response=await f.route.GET(new Request(result.url),{params:Promise.resolve({id})});
    assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');
    assert.match(response.headers.get('cache-control'),/s-maxage=31536000/);assert.match(response.headers.get('cache-control'),/immutable/);
    assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.match(response.headers.get('content-security-policy'),/sandbox/);
    assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format,'png');
    const invalid=await f.route.GET(new Request('https://example.test/invalid'),{params:Promise.resolve({id:'../private'})});assert.equal(invalid.status,404);assert.equal(invalid.headers.get('cache-control'),'no-store');
    const missing=await f.route.GET(new Request(result.url),{params:Promise.resolve({id:randomUUID()})});assert.equal(missing.status,404);
    f.deny();assert.equal((await f.actions.uploadClientLogoAction(data)).ok,false);assert.equal(f.rateCalls(),1);
    assert.equal((await f.q('SELECT count(*)::int n FROM client_website_logos'))[0].n,1);
  }finally{await f.db.close();}
  const limited=await fixture();
  try{
    limited.limit();const data=new FormData();data.set('file',file());
    const result=await limited.actions.uploadClientLogoAction(data);assert.equal(result.ok,false);assert.match(result.error,/Too many requests/);
    assert.equal((await limited.q('SELECT count(*)::int n FROM client_website_logos'))[0].n,0);
  }finally{await limited.db.close();}
  const unavailable=load('src/app/api/client-websites/logos/[id]/route.ts',{'@/lib/custom/service':{query:async()=>{throw Error('Unavailable');}},'@/lib/client-websites/logo-store':assets});
  const response=await unavailable.GET(new Request('https://example.test/logo'),{params:Promise.resolve({id:randomUUID()})});assert.equal(response.status,503);assert.equal(response.headers.get('cache-control'),'no-store');
});

test('an uploaded logo survives draft, saved preview and ordinary account/site handover without Blob storage',async()=>{
  const f=await fixture(true);
  try{
    const data=new FormData();data.set('file',file());
    const upload=await f.actions.uploadClientLogoAction(data);assert.equal(upload.ok,true);
    const id=await drafts.createDraft(f.q,f.owner,{businessName:'Logo Fixture Clinic',ownerName:'Client Owner',email:'logo-client@example.test',phone:'',businessType:'aesthetics',subdomain:'logo-fixture-clinic',templateId:'aurelia-med-spa',logoUrl:upload.url});
    await drafts.setPreview(f.q,f.owner,id,hash('preview'));
    assert.equal((await drafts.previewDraft(f.q,hash('preview'))).document.logoUrl,upload.url);
    await drafts.prepareInvitation(f.q,f.owner,id,0,hash('invite'));
    await drafts.invitationDelivery(f.q,f.owner,id,hash('invite'),'ACCEPTED');
    const accepted=await claim.claimWebsite(f.q,{hash:hash('invite'),revision:0,subdomain:'logo-fixture-clinic',siteId:randomUUID(),userId:randomUUID(),organizationId:randomUUID(),passwordHash:'fixture-only'});
    assert.equal((await f.q('SELECT logo_url FROM business_profiles WHERE organization_id=$1',[accepted.organizationId]))[0].logo_url,upload.url);
    assert.equal((await f.q('SELECT document FROM business_websites WHERE id=$1',[accepted.siteId]))[0].document.logoUrl,upload.url);
    const image=await assets.readClientLogo(f.q,new URL(upload.url).pathname.split('/').at(-1));assert.ok(image.length>0);
    assert.equal((await f.q('SELECT count(*)::int n FROM client_website_logos'))[0].n,1);
  }finally{await f.db.close();}
});
