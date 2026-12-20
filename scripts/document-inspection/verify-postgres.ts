import type { Prisma as InspectionPrisma } from '@axpt/source-authority-join';
import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {registerReceiptInspection,resolveFrenchWardReceipt,commitReceiptWithInspection} from '../../src/domains/security/document-inspection/registration';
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
const admin:Receipt={...r,receiptId:'fixture-a',storageKey:'french-ward/drop/v1/fixture-admin-context/fixture-a',origin:{kind:'ADMINISTRATIVE',principalId:'fixture-admin'}};
const pass:Outcome={disposition:'SCAN_PASSED',reason:'COMPLETE_SCAN',observed:{sha256:r.sha256,etag:r.etag,byteLength:r.byteLength,mediaType:r.mediaType},scanner:{engine:'ClamAV 1.5.5',definitions:{main:'a'.repeat(64),daily:'b'.repeat(64),bytecode:'c'.repeat(64)},definitionVersions:{main:1,daily:1,bytecode:1},dailyBuiltAt:new Date(Date.now()-1000).toISOString(),signatureVerified:true,policy:POLICY}};
async function seedReceipt(tx:Pick<PrismaClient,'$executeRaw'>,r:Receipt){
 await tx.$executeRaw`INSERT INTO "FrenchWardDropFile" ("id","storageKey","sha256","etag","byteLength","mediaType","receivedAt","grantId") VALUES (${r.receiptId},${r.storageKey},${r.sha256},${r.etag},${r.byteLength},${r.mediaType},(${r.receivedAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'),${r.origin.kind==='RECIPIENT_GRANT'?r.origin.grantId:'fixture-admin-context'})`;
}
async function main(){
 const [sentinel]=await db.$queryRaw<{token:string}[]>`SELECT token FROM sec_doc_fixture_guard`;
 if(!sentinel||sentinel.token!==process.env.AXPT_SEC_DOC_FIXTURE_TOKEN)throw Error('Wrong fixture database');
 const rollback:Receipt={...r,receiptId:'rollback',storageKey:'french-ward/drop/v1/fixture-grant/rollback'};
 await assert.rejects(db.$transaction(async (tx: InspectionPrisma.TransactionClient)=>{
  const registered=await commitReceiptWithInspection(tx,rollback.receiptId,()=>seedReceipt(tx,rollback));
  assert.equal(registered.disposition,'PENDING_SCAN');assert.ok(registered.inspectionId);
  throw Error('injected rollback');
 }),{message:'injected rollback'});
 const invalid:Receipt={...r,receiptId:'invalid',storageKey:'wrong-custody-key'};
 await assert.rejects(db.$transaction((tx: InspectionPrisma.TransactionClient)=>commitReceiptWithInspection(tx,invalid.receiptId,()=>seedReceipt(tx,invalid))),{message:'Authoritative receipt mismatch'});
 assert.equal((await db.$queryRaw<unknown[]>`SELECT * FROM "FrenchWardDropFile"`).length,0);
 assert.equal((await db.$queryRaw<unknown[]>`SELECT * FROM "DocumentInspection"`).length,0);
 console.log('PASS atomic receipt + inspection rollback');
 const registration=await db.$transaction((tx: InspectionPrisma.TransactionClient)=>commitReceiptWithInspection(tx,r.receiptId,()=>seedReceipt(tx,r)));
 assert.deepEqual(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>resolveFrenchWardReceipt(tx,r.receiptId)),r);
 await assert.rejects(db.$transaction((tx: InspectionPrisma.TransactionClient)=>registerReceiptInspection(tx,{...r,origin:{kind:'ADMINISTRATIVE',principalId:'fixture-user'}})));
 assert.equal(registration.disposition,'PENDING_SCAN');
 const duplicates=await Promise.all([1,2].map(()=>db.$transaction((tx: InspectionPrisma.TransactionClient)=>registerReceiptInspection(tx,r))));
 assert.equal(duplicates[0].inspectionId,registration.inspectionId);assert.deepEqual(duplicates[0],duplicates[1]);
 await assert.rejects(db.$transaction((tx: InspectionPrisma.TransactionClient)=>registerReceiptInspection(tx,{...r,etag:'wrong'})));
 assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>inspectionAllowsRetrieval(tx,r)),false);
 console.log('PASS duplicate registration and conflicting identity; pending denied');
 const jobs=await Promise.all(['worker-a','worker-b'].map(w=>db.$transaction((tx: InspectionPrisma.TransactionClient)=>claimInspection(tx,w))));
 const first=jobs.find(Boolean)!;assert.ok(first);assert.equal(jobs.filter(Boolean).length,1);
 await assert.rejects(db.$transaction((tx: InspectionPrisma.TransactionClient)=>completeInspection(tx,{...first,workerId:'impostor'},pass)));
 await db.$transaction((tx: InspectionPrisma.TransactionClient)=>completeInspection(tx,first,pass));
 await assert.rejects(db.$transaction((tx: InspectionPrisma.TransactionClient)=>completeInspection(tx,first,pass)));
 assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>inspectionAllowsRetrieval(tx,r)),true);
 assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>inspectionAllowsRetrieval(tx,{...r,etag:'changed'})),false);
 assert.equal((await db.$transaction((tx: InspectionPrisma.TransactionClient)=>registerReceiptInspection(tx,r))).disposition,'SCAN_PASSED');
 await assert.rejects(db.$executeRaw`UPDATE "DocumentInspectionEvent" SET "evidence"='{}'::jsonb`);
 console.log('PASS concurrent claim, fenced completion, object-bound clearance, append-only evidence');
 const adminRollback:Receipt={...admin,receiptId:'admin-rollback',storageKey:'french-ward/drop/v1/fixture-admin-context/admin-rollback'};
 await assert.rejects(db.$transaction(async (tx: InspectionPrisma.TransactionClient)=>{
  const registered=await commitReceiptWithInspection(tx,adminRollback.receiptId,()=>seedReceipt(tx,adminRollback));
  assert.equal(registered.disposition,'PENDING_SCAN');
  throw Error('admin injected rollback');
 }),{message:'admin injected rollback'});
 assert.equal((await db.$queryRaw<unknown[]>`SELECT * FROM "FrenchWardDropFile" WHERE "id"=${adminRollback.receiptId}`).length,0);
 assert.equal((await db.$queryRaw<unknown[]>`SELECT * FROM "DocumentInspection" WHERE "receiptId"=${adminRollback.receiptId}`).length,0);
 const adminRegistration=await db.$transaction((tx: InspectionPrisma.TransactionClient)=>commitReceiptWithInspection(tx,admin.receiptId,()=>seedReceipt(tx,admin)));
 assert.equal(adminRegistration.disposition,'PENDING_SCAN');
 assert.deepEqual(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>resolveFrenchWardReceipt(tx,admin.receiptId)),admin);
 const [adminRow]=await db.$queryRaw<{principalId:string;grantId:string|null}[]>`SELECT "principalId","grantId" FROM "DocumentInspection" WHERE "id"=${adminRegistration.inspectionId}`;
 assert.deepEqual(adminRow,{principalId:'fixture-admin',grantId:null});
 await assert.rejects(db.$transaction((tx: InspectionPrisma.TransactionClient)=>registerReceiptInspection(tx,{...admin,origin:{kind:'ADMINISTRATIVE',principalId:'impostor'}})));
 await assert.rejects(db.$transaction((tx: InspectionPrisma.TransactionClient)=>registerReceiptInspection(tx,{...admin,origin:{kind:'RECIPIENT_GRANT',principalId:'fixture-admin',grantId:'fixture-admin-context'}})));
 assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>inspectionAllowsRetrieval(tx,admin)),false);
 console.log('PASS actual admin attribution, no fabricated recipient grant and cross-origin denial');
 for(let n=1;n<=3;n++){
  const job=await db.$transaction((tx: InspectionPrisma.TransactionClient)=>claimInspection(tx,'worker-a'));assert.ok(job);assert.equal(job.attempt,n);
  await db.$executeRaw`UPDATE "DocumentInspection" SET "leaseExpiresAt"=(clock_timestamp() AT TIME ZONE 'UTC')-interval '1 second' WHERE "id"=${job.inspectionId}`;
  await assert.rejects(db.$transaction((tx: InspectionPrisma.TransactionClient)=>completeInspection(tx,job,pass)));
  assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>claimInspection(tx,'worker-b')),null);
  await db.$executeRaw`UPDATE "DocumentInspection" SET "nextAttemptAt"=(clock_timestamp() AT TIME ZONE 'UTC')-interval '1 second' WHERE "id"=${job.inspectionId}`;
 }
 assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>claimInspection(tx,'worker-b')),null);
 assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>inspectionAllowsRetrieval(tx,admin)),false);
 console.log('PASS expiry recovery and bounded exhaustion; failed retrieval denied');
 const legacy:Receipt={...r,receiptId:'legacy',storageKey:'french-ward/drop/v1/fixture-grant/legacy'};
 await seedReceipt(db,legacy);
 assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>inspectionAllowsRetrieval(tx,legacy)),false);
 assert.equal(await db.$transaction((tx: InspectionPrisma.TransactionClient)=>claimInspection(tx,'worker-b')),null);
 console.log('PASS existing receipt without registration is held; no implicit backfill');
}
main().then(()=>db.$disconnect(),async e=>{console.error(e);await db.$disconnect();process.exitCode=1});
