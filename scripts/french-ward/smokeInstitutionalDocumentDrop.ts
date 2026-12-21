/* Real disposable PostgreSQL authorization, migration, custody and inspection-registration smoke.
 * No actual Blob access or scanner execution; synthetic object evidence only.
 */
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import { PrismaClient, type Prisma } from "@axpt/source-authority-join";
import {parseInstitutionalInvitation,createInstitutionalGrant} from "../../src/domains/institutions/french-ward/document-drop/institutional-reception";
import {getGrant,activeGrant,recognized,openAdministrativeContext} from "../../src/domains/institutions/french-ward/document-drop/intake-context";
import {scopedGrantWhere,scopedFileWhere,revokeScopedGrant,acknowledgeScopedFile} from "../../src/domains/institutions/french-ward/document-drop/reception-scope";
import {parseFile,receptionEnabled,maxFileBytes,maxGrantBytes,maxGrantFiles} from "../../src/domains/institutions/french-ward/document-drop/contract";
import {reserveFileInContext} from "../../src/domains/institutions/french-ward/document-drop/reservation";
import {commitReceiptWithInspection,resolveFrenchWardReceipt,registerReceiptInspection} from "../../src/domains/security/document-inspection/registration";
import {inspectionAllowsRetrieval} from "../../src/domains/security/document-inspection/retrieval";

const url=new URL(process.env.DATABASE_URL??"");
assert.equal(url.protocol,"postgresql:");assert.equal(url.hostname,"127.0.0.1");
assert.equal(url.pathname,"/axpt_drop_01a_fixture");assert.equal(url.username,"drop_fixture");
assert.equal(url.port,process.env.DROP_FIXTURE_PORT);assert.equal(process.env.DIRECT_URL,process.env.DATABASE_URL);
assert.match(process.env.DROP_FIXTURE_NONCE??"",/^[a-f0-9]{32}$/);
const db=new PrismaClient({datasourceUrl:url.toString()});
const tx=<T>(f:(t:Prisma.TransactionClient)=>Promise<T>)=>db.$transaction(f);
let count=0;const pass=(label:string)=>{count++;console.log("PASS "+label);};
const denied=async(label:string,f:()=>Promise<unknown>)=>{await assert.rejects(f);pass(label);};
const owner={userId:"admin-a",sessionId:"session-a"};
const scope="AXPT_INSTITUTIONAL" as const;
const base={operation:"issue",institutionReference:"FIX-A",institutionName:"Fixture Institution A",recipientName:"Fixture Representative",recipientEmail:"representative@example.invalid",representativeCapacity:"Recognized representative",recognitionBasis:"Synthetic authority attestation"};
const request=parseInstitutionalInvitation(base);
const fwId="00000000-0000-4000-8000-000000000001",fwFile="00000000-0000-4000-8000-000000000002";
const legacyAuth="Bearer "+"a".repeat(64);
const bearer=(link:string)=>"Bearer "+new URL(link).hash.slice(1);
const fixturePassword="synthetic-no-account-login";
const sample=(size=128)=>parseFile({id:randomUUID(),name:"sample.pdf",size});
type MintOptions=Parameters<Parameters<typeof reserveFileInContext>[3]>[0];
let minted:MintOptions[]=[];
const mint=async(options:MintOptions)=>{minted.push(options);return "synthetic-no-network";};
const reserve=(auth:string,item:ReturnType<typeof sample>)=>tx(async t=>reserveFileInContext(t,await getGrant(t,auth,scope),item,mint));
async function main(){
  Object.assign(process.env,{AXPT_DROP_INSTITUTION_PENDING_BYTES:"10000000000",AXPT_DROP_INSTITUTION_PENDING_OBJECTS:"10000",AXPT_DROP_AGGREGATE_PENDING_BYTES:"20000000000",AXPT_DROP_AGGREGATE_PENDING_OBJECTS:"20000",AXPT_DROP_MAX_BACKLOG_AGE_MS:"864000000"});
  assert.deepEqual(await db.$queryRaw<{nonce:string}[]>`SELECT nonce FROM "DocUxFixture"`,[{nonce:process.env.DROP_FIXTURE_NONCE}]);pass("isolated database identity");
  delete process.env.AXPT_INSTITUTIONAL_DROP_ENABLED;process.env.FW_DOCUMENT_DROP_ENABLED="true";
  assert(receptionEnabled("FRENCH_WARD"));assert(!receptionEnabled(scope));
  process.env.AXPT_INSTITUTIONAL_DROP_ENABLED="true";delete process.env.FW_DOCUMENT_DROP_ENABLED;
  assert(receptionEnabled(scope));assert(!receptionEnabled("FRENCH_WARD"));pass("independent default-off reception flag");
  for(const extra of [{userId:"admin-a"},{originKind:"ADMINISTRATIVE_INTAKE"},{receptionScope:"FRENCH_WARD"},{credential:"a".repeat(64)},{institutionReference:"../A"},{recognitionBasis:""}])assert.throws(()=>parseInstitutionalInvitation({...base,...extra}));
  assert.throws(()=>scopedGrantWhere(scope));assert.throws(()=>scopedGrantWhere("FRENCH_WARD","FIX-A"));pass("strict context and identity injection rejection");
  const legacy=await db.frenchWardDropGrant.findUniqueOrThrow({where:{id:fwId}});
  assert.equal(legacy.receptionScope,"FRENCH_WARD");assert.equal(legacy.institutionReference,null);
  const receipt=await db.frenchWardDropFile.findUniqueOrThrow({where:{id:fwFile}});
  assert.equal(receipt.sha256,"b".repeat(64));assert(receipt.receivedAt);
  assert.equal(await db.$transaction(async t=>inspectionAllowsRetrieval(t,await resolveFrenchWardReceipt(t,fwFile))),false);
  assert.equal((await tx(t=>getGrant(t,legacyAuth))).id,fwId);pass("legacy grant and receipt preserved; no implicit inspection clearance");
  for(const [label,actor] of [
    ["missing session",{userId:owner.userId}],["foreign session",{userId:owner.userId,sessionId:"session-b"}],
    ["expired session",{userId:owner.userId,sessionId:"session-expired"}],
    ["invalidated session",{userId:owner.userId,sessionId:"session-invalidated"}],
    ["administrator without permission",{userId:"no-permission",sessionId:"session-no-permission"}],
    ["permission without admin role",{userId:"no-admin",sessionId:"session-no-admin"}],
    ["revoked administrator",{userId:"revoked-admin",sessionId:"session-revoked"}]
  ] as const)await denied(label,()=>tx(t=>createInstitutionalGrant(t,actor,request,fixturePassword)));
  const a=await tx(t=>createInstitutionalGrant(t,owner,request,fixturePassword));
  const b=await tx(t=>createInstitutionalGrant(t,owner,parseInstitutionalInvitation({...base,institutionReference:"FIX-B",institutionName:"Fixture Institution B"}),fixturePassword));
  const ga=await tx(t=>getGrant(t,bearer(a.link),scope)),gb=await tx(t=>getGrant(t,bearer(b.link),scope));
  assert.equal(ga.recipientUserId,gb.recipientUserId);assert(ga.recipientUserId);assert.equal(ga.issuedByUserId,owner.userId);
  assert.equal(ga.institutionReference,"FIX-A");assert.equal(gb.institutionReference,"FIX-B");
  assert.equal(ga.expiresAt.getTime()-ga.issuedAt.getTime(),7*86400000);
  assert.equal(ga.credentialHash,createHash("sha256").update(new URL(a.link).hash.slice(1)).digest("hex"));
  assert.equal(await tx(t=>recognized(t,ga.recipientUserId!)),null);
  assert.deepEqual(await db.$queryRaw`SELECT "isAdmin" FROM "User" WHERE id=${ga.recipientUserId}`,[{isAdmin:false}]);
  assert.deepEqual(await db.$queryRaw`SELECT "userId" FROM "UserRole" WHERE "userId"=${ga.recipientUserId}`,[]);
  pass("real neutral recipient identity reused without French-Ward or administrative standing");
  await denied("stable institutional reference cannot be silently renamed",()=>tx(t=>createInstitutionalGrant(t,owner,parseInstitutionalInvitation({...base,institutionName:"Conflicting name"}),fixturePassword)));
  await denied("institution token denied at French-Ward entrance",()=>tx(t=>getGrant(t,bearer(a.link))));
  await denied("French-Ward token denied at institutional entrance",()=>tx(t=>getGrant(t,legacyAuth,scope)));
  await denied("unknown credential denied",()=>tx(t=>getGrant(t,"Bearer "+"c".repeat(64),scope)));
  const admin=await tx(t=>openAdministrativeContext(t,owner));await denied("administrative context cannot resolve as institutional invitation",()=>tx(t=>activeGrant(t,admin.id,scope)));
  const expiredSecret="f".repeat(64);
  await db.frenchWardDropGrant.create({data:{
    id:randomUUID(),receptionScope:scope,verificationMethod:"INVITATION_POSSESSION",originKind:"RECIPIENT_INVITATION",recipientUserId:ga.recipientUserId,recipientName:base.recipientName,
    credentialHash:createHash("sha256").update(expiredSecret).digest("hex"),issuedByUserId:owner.userId,
    issuedAt:new Date(Date.now()-8*86400000),expiresAt:new Date(Date.now()-86400000),
    institutionReference:"FIX-A",institutionName:base.institutionName,representativeCapacity:base.representativeCapacity,recognitionBasis:base.recognitionBasis,invitedEmail:base.recipientEmail
  }});
  await denied("expired institutional credential denied",()=>tx(t=>getGrant(t,"Bearer "+expiredSecret,scope)));
  const quotaA=await tx(t=>createInstitutionalGrant(t,owner,request,fixturePassword));
  const quotaB=await tx(t=>createInstitutionalGrant(t,owner,request,fixturePassword));
  async function seedQuota(grantId:string,sizes:number[]){
    await db.frenchWardDropFile.createMany({data:sizes.map(byteLength=>{const id=randomUUID();return {id,grantId,originalName:"quota.pdf",mediaType:"application/pdf",byteLength,storageKey:"french-ward/drop/v1/"+grantId+"/"+id,tokenExpiresAt:new Date()};})});
  }
  const full=Math.floor(maxGrantBytes/maxFileBytes);
  await seedQuota(quotaA.id,[...Array(full).fill(maxFileBytes),maxGrantBytes-full*maxFileBytes].filter(n=>n>0));
  await seedQuota(quotaB.id,Array(maxGrantFiles).fill(1));
  const before=minted.length;
  await denied("institutional byte quota enforced before token mint",()=>reserve(bearer(quotaA.link),sample(1)));
  await denied("institutional file quota enforced before token mint",()=>reserve(bearer(quotaB.link),sample(1)));
  assert.equal(minted.length,before);
  await denied("database rejects scope mutation",()=>db.frenchWardDropGrant.update({where:{id:fwId},data:{receptionScope:scope}}));
  await denied("database rejects incomplete institutional context",()=>db.frenchWardDropGrant.create({data:{id:randomUUID(),receptionScope:scope,verificationMethod:"INVITATION_POSSESSION",originKind:"RECIPIENT_INVITATION",recipientUserId:ga.recipientUserId,recipientName:"Fixture",credentialHash:"c".repeat(64),issuedByUserId:owner.userId,expiresAt:new Date(Date.now()+3600000)}}));
  await denied("database rejects reassignment of institution",()=>db.frenchWardDropGrant.update({where:{id:a.id},data:{institutionReference:"FIX-B"}}));
  await denied("database rejects reassignment of originating recipient",()=>db.frenchWardDropGrant.update({where:{id:a.id},data:{recipientUserId:"recipient"}}));
  const f=sample();const one=await reserve(bearer(a.link),f),retry=await reserve(bearer(a.link),f);
  assert("storageKey" in one&&"storageKey" in retry);assert.equal(one.storageKey,"french-ward/drop/v1/"+a.id+"/"+f.id);assert.equal(retry.storageKey,one.storageKey);assert.equal(retry.existing,true);
  assert.equal(minted[0].allowOverwrite,false);assert.equal(minted[0].maximumSizeInBytes,128);pass("existing private custody key, retry identity and token restrictions");
  await denied("different institutional invitation cannot reuse reservation identity",()=>reserve(bearer(b.link),f));
  await denied("same invitation cannot overwrite reservation metadata",()=>reserve(bearer(a.link),{...f,byteLength:64}));
  const other=sample();await reserve(bearer(b.link),other);
  assert.equal(await db.frenchWardDropFile.count({where:{...scopedFileWhere(scope,"FIX-A"),id:f.id}}),1);
  assert.equal(await db.frenchWardDropFile.count({where:{...scopedFileWhere(scope,"FIX-B"),id:f.id}}),0);
  assert.equal(await db.frenchWardDropFile.count({where:{...scopedFileWhere("FRENCH_WARD"),id:f.id}}),0);
  assert.equal(await db.frenchWardDropFile.count({where:{...scopedFileWhere(scope,"FIX-A"),id:fwFile}}),0);pass("both institutional and legacy inbox isolation");
  const evidence={receivedAt:new Date(),sha256:"d".repeat(64),etag:"fixture-etag",reconciledByUserId:owner.userId};
  const registered=await tx(t=>commitReceiptWithInspection(t,f.id,()=>t.frenchWardDropFile.update({where:{id:f.id},data:evidence})));
  assert.equal(registered.disposition,"PENDING_SCAN");
  const authoritative=await tx(t=>resolveFrenchWardReceipt(t,f.id));assert.deepEqual(authoritative.origin,{kind:"RECIPIENT_GRANT",principalId:ga.recipientUserId,grantId:a.id});assert.equal(authoritative.sourceDomain,"FRENCH_WARD_DROP");
  assert.equal(await tx(t=>inspectionAllowsRetrieval(t,authoritative)),false);
  const duplicate=await tx(t=>registerReceiptInspection(t,authoritative));assert.equal(duplicate.inspectionId,registered.inspectionId);assert.equal(duplicate.disposition,"PENDING_SCAN");
  await assert.rejects(tx(t=>registerReceiptInspection(t,{...authoritative,sha256:"e".repeat(64)})));pass("one existing atomic receipt and inspection identity, pending scan, conflicting evidence denied");
  const rollback=sample();await reserve(bearer(a.link),rollback);
  await assert.rejects(tx(async t=>{await commitReceiptWithInspection(t,rollback.id,()=>t.frenchWardDropFile.update({where:{id:rollback.id},data:evidence}));throw Error("injected rollback");}),{message:"injected rollback"});
  assert.equal((await db.frenchWardDropFile.findUniqueOrThrow({where:{id:rollback.id}})).receivedAt,null);
  assert.deepEqual(await db.$queryRaw`SELECT id FROM "DocumentInspection" WHERE "receiptId"=${rollback.id}`,[]);
  pass("rollback removes new receipt and inspection");
  assert.equal((await tx(t=>acknowledgeScopedFile(t,owner,f.id,scope,"FIX-B"))).count,0);
  assert.equal((await tx(t=>acknowledgeScopedFile(t,owner,f.id,"FRENCH_WARD"))).count,0);
  assert.equal((await tx(t=>acknowledgeScopedFile(t,owner,f.id,scope,"FIX-A"))).count,1);
  assert.equal(await tx(t=>inspectionAllowsRetrieval(t,authoritative)),false);pass("acknowledgment is scoped and not clearance");
  assert.equal((await tx(t=>revokeScopedGrant(t,owner,a.id,scope,"FIX-B"))).count,0);
  assert.equal((await tx(t=>revokeScopedGrant(t,owner,a.id,"FRENCH_WARD"))).count,0);
  assert.equal((await tx(t=>revokeScopedGrant(t,owner,a.id,scope,"FIX-A"))).count,1);
  await denied("revoked institutional credentials cannot resolve",()=>tx(t=>getGrant(t,bearer(a.link),scope)));
  await denied("revocation cannot be reversed",()=>db.frenchWardDropGrant.update({where:{id:a.id},data:{revokedAt:null}}));
  assert.equal((await tx(t=>getGrant(t,bearer(b.link),scope))).id,b.id);pass("revocation isolates invitation and other institution remains available");
  await db.user.update({where:{id:ga.recipientUserId},data:{email:"changed@example.invalid"},select:{id:true}});
  await denied("changed recipient email invalidates prior attributed invitation",()=>tx(t=>getGrant(t,bearer(b.link),scope)));
  assert.equal((await tx(t=>getGrant(t,legacyAuth))).id,fwId);pass("French-Ward recipient remains eligible");
  console.log("AXPT_INSTITUTIONAL_DROP_DB_PASS "+count);
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
