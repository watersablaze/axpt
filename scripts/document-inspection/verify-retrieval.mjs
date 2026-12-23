import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
registerHooks({resolve(s,c,n){try{return n(s,c)}catch(e){if(s.startsWith('.')&&!s.endsWith('.ts'))return n(s+'.ts',c);throw e}}});
const {verifiedAttachment}=await import('../../src/domains/security/document-inspection/verified-attachment.ts');
const hash=b=>createHash('sha256').update(b).digest('hex');
const data=Buffer.from('synthetic document only');
const receipt={sourceDomain:'FRENCH_WARD_DROP',receiptId:'r',origin:{kind:'RECIPIENT_GRANT',principalId:'p',grantId:'g'},storageKey:'french-ward/drop/v1/g/r',sha256:hash(data),etag:'"synthetic"',byteLength:data.length,mediaType:'application/pdf',receivedAt:new Date(0)};
const allow=async()=>true, sig=()=>new AbortController().signal;
const snapshot=async()=> (await readdir(tmpdir())).filter(x=>x.startsWith('axpt-retrieval-')).sort();
const baseline=await snapshot();
const open=(body=data,meta={},statusCode=200)=>async(key,opts)=>{
 assert.equal(key,receipt.storageKey);assert.equal(opts.access,'private');assert.equal(opts.useCache,false);
 return {statusCode,stream:new ReadableStream({start(c){c.enqueue(body);c.close()}}),blob:{size:data.length,etag:receipt.etag,contentType:receipt.mediaType,...meta}};
};
let count=0;
async function test(name,fn){await fn();assert.deepEqual(await snapshot(),baseline);console.log('PASS',name);count++;}
async function consume(s){return Buffer.from(await new Response(s).arrayBuffer());}
async function denied(read,auth=allow,signal=sig(),ms=2000){await assert.rejects(verifiedAttachment(receipt,read,auth,signal,ms));}
await test('exact snapshot; single private GET; final authorization after complete read',async()=>{
 let calls=0,ended=false,authorized=false;
 const s=await verifiedAttachment(receipt,async()=>{calls++;return {statusCode:200,blob:{size:data.length,etag:receipt.etag,contentType:receipt.mediaType},stream:new ReadableStream({start(c){c.enqueue(data.subarray(0,4));c.enqueue(data.subarray(4));ended=true;c.close();}})}},async()=>{assert.ok(ended);authorized=true;return true},sig());
 assert.ok(authorized);assert.equal(calls,1);assert.deepEqual(await consume(s),data);
});
await test('same metadata altered bytes denied before authorization',async()=>{
 let n=0;await denied(open(Buffer.alloc(data.length,5)),async()=>{n++;return true});assert.equal(n,0);
});
await test('truncated bytes denied',()=>denied(open(data.subarray(1))));
await test('excess bytes denied',()=>denied(open(Buffer.concat([data,data]))));
await test('ETag mismatch denied',()=>denied(open(data,{etag:'other'})));
await test('media mismatch denied',()=>denied(open(data,{contentType:'image/png'})));
await test('size mismatch denied',()=>denied(open(data,{size:0})));
await test('provider non-200 denied',()=>denied(open(data,{},403)));
await test('missing provider object denied',()=>denied(async()=>null));
await test('revoked operator or clearance denied at final authorization',()=>denied(open(),async()=>false));
await test('changed receipt or authorization exception denied',()=>denied(open(),async()=>{throw Error('changed')}));
await test('already cancelled request never fetches',async()=>{const c=new AbortController();c.abort();let n=0;await denied(async()=>{n++;return null},allow,c.signal);assert.equal(n,0)});
await test('stalled opening times out and late stream is cancelled',async()=>{
 let resolve,cancelled=false;const stalled=new Promise(r=>resolve=r);
 await denied(()=>stalled,allow,sig(),30);
 resolve({statusCode:200,stream:new ReadableStream({cancel(){cancelled=true}})});
 await new Promise(r=>setTimeout(r,10));assert.ok(cancelled);
});
await test('stalled reader cancelled on deadline',async()=>{
 let cancelled=false;await denied(async()=>({statusCode:200,blob:{size:data.length,etag:receipt.etag,contentType:receipt.mediaType},stream:new ReadableStream({cancel(){cancelled=true}})}),allow,sig(),30);assert.ok(cancelled);
});
await test('final authorization timeout denies',()=>denied(open(),()=>new Promise(()=>{}),sig(),30));
await test('stream cancel frees temporary custody and admission',async()=>{const s=await verifiedAttachment(receipt,open(),allow,sig());await s.cancel();assert.deepEqual(await consume(await verifiedAttachment(receipt,open(),allow,sig())),data)});
await test('one active retrieval per instance',async()=>{const s=await verifiedAttachment(receipt,open(),allow,sig());await denied(open());await s.cancel();});
await test('request cancellation after verification denies unread delivery',async()=>{const c=new AbortController();const s=await verifiedAttachment(receipt,open(),allow,c.signal);c.abort();await assert.rejects(consume(s));await new Promise(r=>setTimeout(r,20));assert.deepEqual(await consume(await verifiedAttachment(receipt,open(),allow,sig())),data)});
await test('unconsumed attachment expires and frees admission',async()=>{
 const s=await verifiedAttachment(receipt,open(),allow,sig(),50);
 await new Promise(r=>setTimeout(r,80));await assert.rejects(consume(s));
 assert.deepEqual(await consume(await verifiedAttachment(receipt,open(),allow,sig())),data);
});
await test('maximum size 250 MiB verified and delivered in bounded chunks',async()=>{
 const size=250*1024*1024,chunk=Buffer.alloc(256*1024,37),h=createHash('sha256');
 for(let i=0;i<size;i+=chunk.length)h.update(chunk);
 const digest=h.digest('hex'),r={...receipt,byteLength:size,sha256:digest};
 let emitted=0;
 const s=await verifiedAttachment(r,async()=>({statusCode:200,blob:{size,etag:r.etag,contentType:r.mediaType},stream:new ReadableStream({pull(c){if(emitted===size)c.close();else{c.enqueue(chunk);emitted+=chunk.length;}}})}),allow,sig());
 const rd=s.getReader(),out=createHash('sha256');let total=0;
 for(;;){const {done,value}=await rd.read();if(done)break;assert.ok(value.length<=chunk.length);total+=value.length;out.update(value);}
 assert.equal(total,size);assert.equal(out.digest('hex'),digest);
});
await test('above maximum denied without storage',async()=>{let called=false;await assert.rejects(verifiedAttachment({...receipt,byteLength:250*1024*1024+1},async()=>{called=true;return null},allow,sig()));assert.equal(called,false)});
console.log('RETRIEVAL_ASSERTIONS_PASS='+count);
// Actual route with synthetic dependency adapters, not a hosted authorization test.
const routeState={};
globalThis.__axptRouteFixture=routeState;
const mod=body=>'data:text/javascript,'+encodeURIComponent(body);
const root=new URL('../../',import.meta.url);
const fake={
 '@vercel/blob':mod('export const get=(...a)=>globalThis.__axptRouteFixture.get(...a);'),
 '@/domains/institutions/french-ward/document-drop/server':mod('export const noStore={"Cache-Control":"private, no-store"};export const operator=()=>globalThis.__axptRouteFixture.operator();'),
 '@/domains/institutions/french-ward/document-drop/contract':mod('export const uuid=/^[a-f0-9-]{36}$/;'),
 '@/domains/instruments/atelier/db':mod('export const atelierPrisma={$transaction:f=>f({frenchWardDropFile:{findFirst:async()=>({originalName:"synthetic.pdf"})}})};'),
 '@/domains/institutions/french-ward/document-drop/intake-context':mod('export const lockOperator=(...a)=>globalThis.__axptRouteFixture.lock(...a);'),
 '@/domains/security/document-inspection/registration':mod('export const resolveFrenchWardReceipt=()=>globalThis.__axptRouteFixture.resolve();'),
 '@/domains/security/document-inspection/retrieval':mod('export const inspectionAllowsRetrieval=()=>globalThis.__axptRouteFixture.gate();')
};
registerHooks({resolve(s,c,n){
 if(Object.hasOwn(fake,s))return {url:fake[s],shortCircuit:true};
 if(s.startsWith('@/domains/security/document-inspection/'))return n(new URL('src/'+s.slice(2)+'.ts',root).href,c);
 return n(s,c);
}});
const {GET}=await import('../../app/api/admin/french-ward/document-inbox/[id]/route.ts');
const actor={userId:'operator',sessionId:'session'};
function runRoute({initial=true,initialGate=true,final=true,changed=false,revoked=false,altered=false,locked=true}={}){
 let operators=0,resolutions=0,gates=0,gets=0,locks=0;
 Object.assign(routeState,{
  operator:async()=>{operators++;return operators===1?(initial?actor:null):(revoked?null:actor)},
  lock:async()=>{locks++;if(locks===2&&!locked)throw Error('Revoked persisted session')},
  resolve:async()=>{resolutions++;return resolutions===2&&changed?{...receipt,etag:'changed'}:receipt},
  gate:async()=>{gates++;return gates===1?initialGate:final},
  get:async(...args)=>{gets++;return open(altered?Buffer.alloc(data.length):data)(...args)}
 });
 return {response:GET(new Request('https://fixture.invalid'),{params:Promise.resolve({id:'11111111-1111-4111-8111-111111111111'})}),counts:()=>({operators,resolutions,gates,gets,locks})};
}
let routeTests=0;
async function routeTest(name,opts,status){
 await test(name,async()=>{
  const {response,counts}=runRoute(opts);const r=await response;assert.equal(r.status,status);
  if(status===200){assert.deepEqual(Buffer.from(await r.arrayBuffer()),data);assert.equal(r.headers.get('content-type'),'application/octet-stream');assert.ok(r.headers.get('content-disposition').startsWith('attachment;'));assert.deepEqual(counts(),{operators:2,resolutions:2,gates:2,gets:1,locks:2});}
  else{assert.equal((await r.arrayBuffer()).byteLength,0);if(opts.initial===false||opts.initialGate===false)assert.equal(counts().gets,0);}
 });routeTests++;
}
await routeTest('actual route exact authorized bytes',{},200);
await routeTest('actual route initial unauthorized denial',{initial:false},404);
await routeTest('actual route initial clearance denial',{initialGate:false},404);
await routeTest('actual route final operator revocation denied',{revoked:true},404);
await routeTest('actual route final persisted authorization denied',{locked:false},404);
await routeTest('actual route final receipt changed denied',{changed:true},404);
await routeTest('actual route final clearance denied',{final:false},404);
await routeTest('actual route altered object denied',{altered:true},404);
console.log('ACTUAL_ROUTE_SYNTHETIC_ASSERTIONS_PASS='+routeTests);
console.log('TOTAL_RETRIEVAL_ASSERTIONS_PASS='+count);
