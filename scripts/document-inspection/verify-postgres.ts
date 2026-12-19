import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {registerReceiptInspection} from '../../src/domains/security/document-inspection/registration';
import {claimInspection,completeInspection} from '../../src/domains/security/document-inspection/jobs';
import {inspectionAllowsRetrieval} from '../../src/domains/security/document-inspection/retrieval';
import {POLICY,type Outcome} from '../../src/domains/security/document-inspection/outcome';
import type {Receipt} from '../../src/domains/security/document-inspection/contract';
// Launcher creates a fresh locally-only DB and sentinel; no inherited production URL.
const url=process.env.AXPT_SEC_DOC_FIXTURE_URL;
if(!url)throw Error('Disposable fixture URL required');
const parsed=new URL(url);
if(parsed.hostname!=='127.0.0.1'||parsed.pathname!=='/axpt_sec_doc_fixture'||process.env.DATABASE_URL!==url||process.env.DIRECT_URL!==url)throw Error('Refusing non-fixture target');
const db=new PrismaClient({datasourceUrl:url});
const r:Receipt={sourceDomain:'FRENCH_WARD_DROP',receiptId:'fixture-r',origin:{kind:'RECIPIENT_GRANT',principalId:'fixture-user',grantId:'fixture-grant'},storageKey:'french-ward/drop/v1/fixture-grant/fixture-r',sha256:'a'.repeat(64),etag:'"fixture"',byteLength:42,mediaType:'image/png',receivedAt:new Date(0)};
const admin:Receipt={...r,receiptId:'fixture-a',storageKey:'french-ward/drop/admin/fixture-a',origin:{kind:'ADMINISTRATIVE',principalId:'fixture-admin'}};
const pass:Outcome={disposition:'SCAN_PASSED',reason:'COMPLETE_SCAN',observed:{sha256:r.sha256,etag:r.etag,byteLength:r.byteLength,mediaType:r.mediaType},scanner:{engine:'ClamAV 1.5.5',definitions:{main:'a'.repeat(64),daily:'b'.repeat(64),bytecode:'c'.repeat(64)},definitionVersions:{main:1,daily:1,bytecode:1},dailyBuiltAt:new Date(Date.now()-1000).toISOString(),signatureVerified:true,policy:POLICY}};
async function seedReceipt(tx:Pick<PrismaClient,'$executeRaw'>,r:Receipt){
 await tx.$executeRaw`INSERT INTO "FrenchWardDropFile" ("id","storageKey","sha256","etag","byteLength","mediaType","receivedAt","grantId") VALUES (${r.receiptId},${r.storageKey},${r.sha256},${r.etag},${r.byteLength},${r.mediaType},(${r.receivedAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'),${r.origin.kind==='RECIPIENT_GRANT'?r.origin.grantId:null})`;
}
async function main(){
 const [sentinel]=await db.$queryRaw<{token:string}[]>`SELECT token FROM sec_doc_fixture_guard`;
 if(!sentinel||sentinel.token!==process.env.AXPT_SEC_DOC_FIXTURE_TOKEN)throw Error('Wrong fixture database');
 await assert.rejects(db.$transaction(async tx=>{await seedReceipt(tx,{...r,receiptId:'rollback'});const registered = await registerReceiptInspection(tx,{...r,receiptId:'rollback'});
 assert.equal(registered.disposition,'PENDING_SCAN');
 assert.ok(registered.inspectionId);
 throw Error('injected rollback')}),
 {message:'injected rollback'});
 assert.equal((await db.$queryRaw<unknown[]>`SELECT * FROM "FrenchWardDropFile"`).length,0);
 assert.equal((await db.$queryRaw<unknown[]>`SELECT * FROM "DocumentInspection"`).length,0);
 console.log('PASS atomic receipt + inspection rollback');
 const registration=await db.$transaction(async tx=>{await seedReceipt(tx,r);return registerReceiptInspection(tx,r)});
 assert.equal(registration.disposition,'PENDING_SCAN');
 const duplicates=await Promise.all([1,2].map(()=>db.$transaction(tx=>registerReceiptInspection(tx,r))));
 assert.equal(duplicates[0].inspectionId,registration.inspectionId);assert.deepEqual(duplicates[0],duplicates[1]);
 await assert.rejects(db.$transaction(tx=>registerReceiptInspection(tx,{...r,etag:'wrong'})));
 assert.equal(await db.$transaction(tx=>inspectionAllowsRetrieval(tx,r)),false);
 console.log('PASS duplicate registration and conflicting identity; pending denied');
 const jobs=await Promise.all(['worker-a','worker-b'].map(w=>db.$transaction(tx=>claimInspection(tx,w))));
 const first=jobs.find(Boolean)!;assert.ok(first);assert.equal(jobs.filter(Boolean).length,1);
 await assert.rejects(db.$transaction(tx=>completeInspection(tx,{...first,workerId:'impostor'},pass)));
 await db.$transaction(tx=>completeInspection(tx,first,pass));
 await assert.rejects(db.$transaction(tx=>completeInspection(tx,first,pass)));
 assert.equal(await db.$transaction(tx=>inspectionAllowsRetrieval(tx,r)),true);
 assert.equal(await db.$transaction(tx=>inspectionAllowsRetrieval(tx,{...r,etag:'changed'})),false);
 assert.equal((await db.$transaction(tx=>registerReceiptInspection(tx,r))).disposition,'SCAN_PASSED');
 await assert.rejects(db.$executeRaw`UPDATE "DocumentInspectionEvent" SET "evidence"='{}'::jsonb`);
 console.log('PASS concurrent claim, fenced completion, object-bound clearance, append-only evidence');
 await db.$transaction(async tx=>{await seedReceipt(tx,admin);await registerReceiptInspection(tx,admin)});
 for(let n=1;n<=3;n++){
  const job=await db.$transaction(tx=>claimInspection(tx,'worker-a'));assert.ok(job);assert.equal(job.attempt,n);
  await db.$executeRaw`UPDATE "DocumentInspection" SET "leaseExpiresAt"=(clock_timestamp() AT TIME ZONE 'UTC')-interval '1 second' WHERE "id"=${job.inspectionId}`;
  await assert.rejects(db.$transaction(tx=>completeInspection(tx,job,pass)));
  assert.equal(await db.$transaction(tx=>claimInspection(tx,'worker-b')),null);
  await db.$executeRaw`UPDATE "DocumentInspection" SET "nextAttemptAt"=(clock_timestamp() AT TIME ZONE 'UTC')-interval '1 second' WHERE "id"=${job.inspectionId}`;
 }
 assert.equal(await db.$transaction(tx=>claimInspection(tx,'worker-b')),null);
 assert.equal(await db.$transaction(tx=>inspectionAllowsRetrieval(tx,admin)),false);
 console.log('PASS expiry recovery and bounded exhaustion; failed retrieval denied');
}
main().then(()=>db.$disconnect(),async e=>{console.error(e);await db.$disconnect();process.exitCode=1});
