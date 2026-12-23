import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { PrismaClient } from "@axpt/source-authority-join";
import type { Prisma } from "@axpt/source-authority-join";
import { administrativeIntakeEnabled, parseFile, maxFileBytes, maxGrantBytes, maxGrantFiles, uploadLifetimeMs } from "../../src/domains/institutions/french-ward/document-drop/contract";
import { activeAdministrativeContext, activeGrant, cancelAdministrativeContext, fileForAdministrativeContext, getGrant, openAdministrativeContext } from "../../src/domains/institutions/french-ward/document-drop/intake-context";
import { reserveFileInContext } from "../../src/domains/institutions/french-ward/document-drop/reservation";
import { parseAdministrativeRequest } from "../../src/domains/institutions/french-ward/document-drop/admin-request";
import { isSameOriginMutation } from "../../src/domains/auth/isSameOriginMutation";

const url=new URL(process.env.DATABASE_URL??"");
assert.equal(url.protocol,"postgresql:");
assert.equal(url.hostname,"127.0.0.1");
assert.equal(url.pathname,"/axpt_doc_ux_01c_fixture");
assert.equal(url.username,"axpt_doc_ux_fixture");
assert.equal(url.port,process.env.DOC_UX_FIXTURE_PORT);
assert.equal(process.env.DIRECT_URL,process.env.DATABASE_URL);
assert.match(process.env.DOC_UX_FIXTURE_NONCE??"",/^[a-f0-9]{32}$/);

const db=new PrismaClient({datasourceUrl:url.toString()});
const owner={userId:"admin-a",sessionId:"session-a"};
const other={userId:"admin-b",sessionId:"session-b"};
const recipientGrant="00000000-0000-4000-8000-000000000001";
const legacyFile="00000000-0000-4000-8000-000000000002";
const secret="a".repeat(64);
let count=0;
const pass=(label:string)=>{count++;console.log("PASS "+label);};
const tx=<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>)=>db.$transaction(fn);
const denied=async(label:string,fn:()=>Promise<unknown>)=>{await assert.rejects(fn);pass(label);};
const sample=(size=128)=>parseFile({id:randomUUID(),name:"sample.pdf",size,context:"Fixture",notes:"Synthetic"});
type MintOptions=Parameters<Parameters<typeof reserveFileInContext>[3]>[0];
let minted:MintOptions[]=[];
const mint=async(options:MintOptions)=>{minted.push(options);return "synthetic-token-no-network";};

async function main(){
  const marker=await db.$queryRaw<{nonce:string}[]>`SELECT nonce FROM "DocUxFixture"`;
  assert.deepEqual(marker,[{nonce:process.env.DOC_UX_FIXTURE_NONCE}]);
  pass("isolated fixture identity");

  process.env.FW_DOCUMENT_DROP_ENABLED="true";
  process.env.FW_DOCUMENT_ADMIN_INTAKE_ENABLED="true";
  assert.equal(administrativeIntakeEnabled(),false);
  pass("independent candidate cannot enable administrative receipt pathway");

  const id=randomUUID();
  for (const input of [
    {operation:"open",userId:"admin-b"},
    {operation:"open",credential:secret},
    {operation:"reserve",contextId:id,file:{id,name:"x.pdf",size:1,issuedByUserId:"admin-b"}},
    {operation:"finalize",contextId:id,id,receiptId:id},
    {operation:"cancel",contextId:"invalid"},
    {operation:"issue",userId:"recipient"},
  ]) assert.throws(()=>parseAdministrativeRequest(input));
  assert.deepEqual(parseAdministrativeRequest({operation:"open"}),{operation:"open"});
  assert.equal(parseAdministrativeRequest({operation:"reserve",contextId:id,file:{id,name:"x.pdf",size:1}}).operation,"reserve");
  pass("strict admin request parser rejects principal/credential injection and recipient operations");

  const request=(origin?:string)=>new Request("https://axpt.example/api/admin/intake",{method:"POST",headers:origin?{origin}:{}});
  assert(isSameOriginMutation(request("https://axpt.example"),"production"));
  assert(!isSameOriginMutation(request("https://other.example"),"production"));
  assert(!isSameOriginMutation(request(),"production"));
  pass("same origin only");

  const legacy=await db.frenchWardDropGrant.findUniqueOrThrow({where:{id:recipientGrant}});
  assert.equal(legacy.originKind,"RECIPIENT_INVITATION");
  assert.equal(legacy.recipientUserId,"recipient");
  assert.equal(legacy.credentialHash,createHash("sha256").update(secret).digest("hex"));
  const prior=await db.frenchWardDropFile.findUniqueOrThrow({where:{id:legacyFile}});
  assert.equal(prior.grantId,recipientGrant);
  assert.equal(prior.storageKey,"legacy-object");
  assert.equal(prior.sha256,"b".repeat(64));
  assert(prior.receivedAt);
  pass("migration preserves preexisting invitation and receipt identity/evidence");

  for(const [label,actor] of [
    ["missing session",{userId:owner.userId}],
    ["session belongs to another principal",{userId:owner.userId,sessionId:other.sessionId}],
    ["expired session",{userId:owner.userId,sessionId:"session-expired"}],
    ["invalidated session",{userId:owner.userId,sessionId:"session-invalidated"}],
    ["administrator without SYSTEM_MANAGE_AUTH",{userId:"no-permission",sessionId:"session-no-permission"}],
    ["permission without administrator standing",{userId:"no-admin",sessionId:"session-no-admin"}],
    ["revoked admin assignment",{userId:"revoked-admin",sessionId:"session-revoked"}],
  ] as const) await denied(label,()=>tx(t=>openAdministrativeContext(t,actor)));

  const contexts=await Promise.all([tx(t=>openAdministrativeContext(t,owner)),tx(t=>openAdministrativeContext(t,owner))]);
  assert.equal(contexts[0].id,contexts[1].id);
  assert.equal(await db.frenchWardDropGrant.count({where:{originKind:"ADMINISTRATIVE_INTAKE",issuedByUserId:owner.userId}}),1);
  const context=contexts[0];
  const stored=await db.frenchWardDropGrant.findUniqueOrThrow({where:{id:context.id}});
  assert.deepEqual([stored.originKind,stored.recipientName,stored.recipientUserId,stored.credentialHash,stored.issuedByUserId],
    ["ADMINISTRATIVE_INTAKE",null,null,null,owner.userId]);
  assert.equal(stored.expiresAt.getTime()-stored.issuedAt.getTime(),86400000);
  pass("concurrent open is idempotent, principal-attributed and non-invitation");

  const contextB=await tx(t=>openAdministrativeContext(t,other));
  await denied("another administrator cannot resolve owned context",()=>tx(t=>activeAdministrativeContext(t,other,context.id)));
  await denied("another administrator cannot cancel owned context",()=>tx(t=>cancelAdministrativeContext(t,other,context.id)));
  await denied("administrative resolver excludes recipient grant",()=>tx(t=>activeAdministrativeContext(t,owner,recipientGrant)));
  await denied("recipient resolver excludes administrative context",()=>tx(t=>activeGrant(t,context.id)));
  await denied("invalid recipient credential denied",()=>tx(t=>getGrant(t,"Bearer "+"c".repeat(64))));
  assert.equal((await tx(t=>getGrant(t,"Bearer "+secret))).id,recipientGrant);
  pass("original recipient credential and standing still resolve");

  const badBase={id:randomUUID(),issuedByUserId:owner.userId,expiresAt:new Date(Date.now()+60000)};
  await denied("database rejects invitation missing recipient and credential",()=>db.frenchWardDropGrant.create({data:badBase}));
  await denied("database rejects admin origin with recipient fields",()=>db.frenchWardDropGrant.create({data:{...badBase,originKind:"ADMINISTRATIVE_INTAKE",recipientUserId:"recipient",recipientName:"Fictitious",credentialHash:"c".repeat(64)}}));

  const item=sample();
  const reserve=(ctx:string,actor:typeof owner,it:ReturnType<typeof parseFile>)=>
    tx(async t=>reserveFileInContext(t,await activeAdministrativeContext(t,actor,ctx),it,mint));
  const first=await reserve(context.id,owner,item);
  assert.equal(first.id,item.id);
  assert.equal(first.received,false);
  assert.equal((await db.frenchWardDropFile.findUniqueOrThrow({where:{id:item.id}})).grantId,context.id);
  const firstMint=minted.at(-1)!;
  assert.equal(firstMint.pathname,"french-ward/drop/v1/"+context.id+"/"+item.id);
  assert.equal(firstMint.allowOverwrite,false);
  assert.equal(firstMint.addRandomSuffix,false);
  assert.equal(firstMint.maximumSizeInBytes,item.byteLength);
  assert.deepEqual(firstMint.allowedContentTypes,[item.mediaType]);
  assert(firstMint.validUntil!<=Date.now()+uploadLifetimeMs);
  assert(firstMint.validUntil!<=context.expiresAt.getTime());
  pass("same immutable storage path and scoped token restrictions");

  const again=await reserve(context.id,owner,item);
  assert.equal(again.existing,true);
  assert.equal(await db.frenchWardDropFile.count({where:{id:item.id}}),1);
  assert.equal((await tx(t=>fileForAdministrativeContext(t,owner,context.id,item.id))).id,item.id);
  pass("retry reuses file identity and original context");
  await denied("metadata conflict cannot replace reservation",()=>reserve(context.id,owner,{...item,originalName:"different.pdf"}));
  await denied("cross-context file identity conflict",()=>reserve(contextB.id,other,item));
  await denied("cross-context finalize resolver denies file",()=>tx(t=>fileForAdministrativeContext(t,other,contextB.id,item.id)));
  await denied("other administrator cannot resolve file for confirmation",()=>tx(t=>fileForAdministrativeContext(t,other,context.id,item.id)));

  await db.frenchWardDropFile.update({where:{id:item.id},data:{verificationAttempts:3}});
  await denied("verification attempt exhaustion rejects reservation retry",()=>reserve(context.id,owner,item));

  // Use the actual original reservation function for aggregate-byte and file-count limits.
  let bytes=128;
  while(bytes+maxFileBytes<=maxGrantBytes){
    await reserve(context.id,owner,sample(maxFileBytes));bytes+=maxFileBytes;
  }
  await reserve(context.id,owner,sample(maxGrantBytes-bytes));
  await denied("cumulative byte quota enforced before token mint",()=>reserve(context.id,owner,sample(1)));
  for(let k=0;k<maxGrantFiles;k++)await reserve(contextB.id,other,sample(1));
  await denied("file count quota enforced before token mint",()=>reserve(contextB.id,other,sample(1)));
  assert.equal(await db.frenchWardDropFile.count({where:{grantId:contextB.id}}),maxGrantFiles);

  await db.$executeRaw`UPDATE "Session" SET "invalidatedAt"=CURRENT_TIMESTAMP WHERE id='session-a'`;
  await denied("session invalidation after reservation denies finalization",()=>tx(t=>fileForAdministrativeContext(t,owner,context.id,item.id)));
  await db.$executeRaw`UPDATE "Session" SET "invalidatedAt"=NULL WHERE id='session-a'`;
  await db.$executeRaw`UPDATE "UserRole" SET "revokedAt"=CURRENT_TIMESTAMP WHERE "userId"='admin-a'`;
  await denied("role revocation after reservation denies finalization",()=>tx(t=>fileForAdministrativeContext(t,owner,context.id,item.id)));
  await db.$executeRaw`UPDATE "UserRole" SET "revokedAt"=NULL WHERE "userId"='admin-a'`;

  assert.equal((await tx(t=>cancelAdministrativeContext(t,owner,context.id))).changed,true);
  assert.equal((await tx(t=>cancelAdministrativeContext(t,owner,context.id))).changed,false);
  await denied("cancelled context cannot reserve",()=>reserve(context.id,owner,sample(1)));
  await denied("cancelled context cannot confirm",()=>tx(t=>fileForAdministrativeContext(t,owner,context.id,item.id)));
  await denied("cancel cannot reset quota by opening a fresh context",()=>tx(t=>openAdministrativeContext(t,owner)));
  assert.equal((await db.frenchWardDropFile.findUniqueOrThrow({where:{id:item.id}})).receivedAt,null);
  pass("cancellation does not manufacture receipt");

  await db.frenchWardDropGrant.update({where:{id:contextB.id},data:{issuedAt:new Date(Date.now()-86401000),expiresAt:new Date(Date.now()-1000)}});
  await denied("expired context denied",()=>tx(t=>activeAdministrativeContext(t,other,contextB.id)));
  assert.notEqual((await tx(t=>openAdministrativeContext(t,other))).id,contextB.id);
  pass("expiry permits next bounded intake context");

  await db.$executeRaw`UPDATE "FrenchWardInstitutionalParticipant" SET "endedAt"=CURRENT_TIMESTAMP WHERE "userId"='recipient'`;
  await denied("recipient standing termination still revokes eligibility",()=>tx(t=>getGrant(t,"Bearer "+secret)));
  assert.equal(await db.frenchWardDropFile.count({where:{grant:{originKind:"ADMINISTRATIVE_INTAKE"},receivedAt:{not:null}}}),0);
  pass("all administrative test reservations remain unreceived");
  console.log("FW_ADMINISTRATIVE_DOCUMENT_INTAKE_PASS "+count);
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
