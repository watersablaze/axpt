import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(s,c,n){try{return n(s,c)}catch(e){if(s.startsWith('.')&&!s.endsWith('.ts'))return n(s+'.ts',c);throw e}}});
const {PrismaClient}=await import('@prisma/client');
const {resolveFrenchWardReceipt,registerHistoricalFrenchWardReceipts}=await import('../../src/domains/security/document-inspection/registration.ts');
const {inspectionAllowsRetrieval}=await import('../../src/domains/security/document-inspection/retrieval.ts');
const {claimInspection,completeInspection}=await import('../../src/domains/security/document-inspection/jobs.ts');
const {POLICY}=await import('../../src/domains/security/document-inspection/outcome.ts');
const url=process.env.AXPT_SEC_DOC_FIXTURE_URL;
assert.ok(url);const u=new URL(url);
assert.equal(u.hostname,'127.0.0.1');assert.equal(u.pathname,'/axpt_sec_doc_fixture');
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const db=new PrismaClient({datasourceUrl:url});const tx=f=>db.$transaction(f);
const enroll=ids=>tx(t=>registerHistoricalFrenchWardReceipts(t,ids));
const resolve=id=>tx(t=>resolveFrenchWardReceipt(t,id));
const eligible=r=>tx(t=>inspectionAllowsRetrieval(t,r));
const original=()=>db.$queryRaw`SELECT * FROM "FrenchWardDropFile" ORDER BY id`;
const rows=()=>db.$queryRaw`SELECT * FROM "DocumentInspection" ORDER BY "receiptId"`;
async function seed(id,grant='fixture-grant',invalid=''){
 const key=invalid==='key'?'wrong-custody-key':`french-ward/drop/v1/${grant}/${id}`;
 await db.$executeRaw`INSERT INTO "FrenchWardDropFile" ("id","grantId","originalName","mediaType","byteLength","storageKey","reservedAt","tokenExpiresAt","receivedAt","sha256","etag","rejectedAt")
 VALUES (${id},${grant},'synthetic.png','image/png',42,${key},timestamp '2026-01-01',timestamp '2026-02-01',
 ${['unreceived','rejected'].includes(invalid)?null:'2026-01-01T00:00:00Z'}::timestamptz AT TIME ZONE 'UTC',
 ${['hash','unreceived','rejected'].includes(invalid)?null:'a'.repeat(64)},${['etag','unreceived','rejected'].includes(invalid)?null:'"synthetic"'},
 ${invalid==='rejected'?'2026-01-01T00:00:00Z':null}::timestamptz AT TIME ZONE 'UTC')`;
}
let n=0;async function test(name,f){await f();console.log('PASS',name);n++}
try{
 const [guard]=await db.$queryRaw`SELECT token FROM sec_doc_fixture_guard`;
 assert.equal(guard?.token,process.env.AXPT_SEC_DOC_FIXTURE_TOKEN);
 const legacy=await resolve('legacy-before');
 await test('preexisting receipt held before explicit enrollment',async()=>{assert.equal(await eligible(legacy),false);assert.equal((await rows()).length,0)});
 await seed('admin-legacy','fixture-admin-context');
 await seed('z-invalid','fixture-grant','key');await seed('a-rollback');
 await seed('unreceived','fixture-grant','unreceived');await seed('no-hash','fixture-grant','hash');await seed('no-etag','fixture-grant','etag');await seed('rejected','fixture-grant','rejected');
 const prior=await original();
 await test('reject empty, oversized, invalid IDs and nontransaction client',async()=>{
  for(const ids of [[],Array(26).fill('legacy-before'),[''],['../../not-receipt']])await assert.rejects(enroll(ids));
  await assert.rejects(registerHistoricalFrenchWardReceipts(db,['legacy-before']));
  assert.equal((await rows()).length,0);
 });
 await test('atomic invalid batch rollback',async()=>{await assert.rejects(enroll(['a-rollback','z-invalid']));assert.equal((await rows()).length,0)});
 await test('unreceived, rejected, missing hash, missing ETag, wrong key and missing receipt denied',async()=>{
  for(const id of ['unreceived','rejected','no-hash','no-etag','z-invalid','missing'])await assert.rejects(enroll([id]));
  assert.equal((await rows()).length,0);
 });
 let result;
 await test('explicit legacy registration pending; both origins preserved',async()=>{
  result=await enroll(['legacy-before','admin-legacy','legacy-before']);
  assert.equal(result.length,2);assert.ok(result.every(r=>r.disposition==='PENDING_SCAN'));
  const admin=await resolve('admin-legacy'),all=await rows();
  assert.deepEqual(admin.origin,{kind:'ADMINISTRATIVE',principalId:'fixture-admin'});
  assert.deepEqual(legacy.origin,{kind:'RECIPIENT_GRANT',principalId:'fixture-user',grantId:'fixture-grant'});
  for(const r of [admin,legacy]){const row=all.find(x=>x.receiptId===r.receiptId);for(const f of ['sourceDomain','receiptId','storageKey','sha256','etag','byteLength','mediaType','receivedAt'])assert.deepEqual(row[f],r[f]);assert.equal(await eligible(r),false);}
 });
 await test('duplicate concurrent historical enrollment preserves original identity',async()=>{
  const [a,b]=await Promise.all([enroll(['legacy-before','admin-legacy']),enroll(['admin-legacy','legacy-before'])]);
  assert.deepEqual(a,result);assert.deepEqual(b,result);assert.equal((await rows()).length,2);
 });
 await test('ordinary worker completion, duplicate pass and threat dispositions preserved',async()=>{
  const statuses=new Map();
  for(let i=0;i<2;i++){
   const job=await tx(t=>claimInspection(t,'legacy-fixture-worker'));assert.ok(job);
   const r=job.receipt??await resolve((await rows()).find(x=>x.id===job.inspectionId).receiptId);
   const disposition=r.receiptId==='legacy-before'?'SCAN_PASSED':'THREAT_DETECTED';
   const outcome={disposition,reason:disposition==='SCAN_PASSED'?'COMPLETE_SCAN':'THREAT_DETECTED',
    observed:{sha256:r.sha256,etag:r.etag,byteLength:r.byteLength,mediaType:r.mediaType},
    scanner:{engine:'ClamAV 1.5.5',definitions:{main:'a'.repeat(64),daily:'b'.repeat(64),bytecode:'c'.repeat(64)},definitionVersions:{main:1,daily:1,bytecode:1},dailyBuiltAt:new Date(Date.now()-1000).toISOString(),signatureVerified:true,policy:POLICY}};
   await tx(t=>completeInspection(t,job,outcome));statuses.set(r.receiptId,disposition);
  }
  const before=await rows(),repeat=await enroll(['admin-legacy','legacy-before']);
  assert.deepEqual(await rows(),before);
  for(const x of repeat)assert.equal(x.disposition,statuses.get(x.receiptId));
  assert.equal(await eligible(legacy),true);assert.equal(await eligible(await resolve('admin-legacy')),false);
  assert.equal(await eligible({...legacy,sha256:'b'.repeat(64)}),false);
 });
 await test('source custody remains byte-for-byte unchanged; only selected receipts registered',async()=>{
  assert.deepEqual(await original(),prior);assert.equal((await rows()).length,2);
  const events=await db.$queryRaw`SELECT * FROM "DocumentInspectionEvent"`;assert.equal(events.length,2);
 });
 console.log('LEGACY_PG17_ASSERTIONS_PASS='+n);
}finally{await db.$disconnect()}
