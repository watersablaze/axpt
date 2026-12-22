/* DROP-02H B: disposable PostgreSQL, no real storage or invitations.
 * A: only negative reservation-retention evidence; provider finality unproved.
 */
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {PrismaClient,type Prisma} from "@axpt/source-authority-join";
import {createInstitutionalGrant,parseInstitutionalInvitation} from "../../src/domains/institutions/french-ward/document-drop/institutional-reception";
import {getGrant} from "../../src/domains/institutions/french-ward/document-drop/intake-context";
import {fileForRecipientRecovery} from "../../src/domains/institutions/french-ward/document-drop/custody-recovery";
import {parseFile,administrativeIntakeEnabled} from "../../src/domains/institutions/french-ward/document-drop/contract";
import {reserveFileInContext} from "../../src/domains/institutions/french-ward/document-drop/reservation";
import {pendingReception,receptionCapacityDecision,receptionCapacityConfig} from "../../src/domains/institutions/french-ward/document-drop/capacity";
import {classifyReceptionFailure} from "../../src/domains/institutions/french-ward/document-drop/diagnostic-contract";
import {recordReceptionDiagnostic,readReceptionDiagnostics,withReceptionDiagnostics} from "../../src/domains/institutions/french-ward/document-drop/diagnostics";
import {commitReceiptWithInspection} from "../../src/domains/security/document-inspection/registration";
import {probeDropBlob} from "../../src/domains/institutions/french-ward/document-drop/verification";
import {generalDomainEventWhere} from "../../src/core/events/generalEventVisibility";
const url=new URL(process.env.DATABASE_URL??"");
assert.equal(url.protocol,"postgresql:");assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/axpt_drop_02h_fixture");assert.equal(url.username,"drop_fixture");assert.equal(url.port,process.env.DROP_FIXTURE_PORT);assert.equal(process.env.DIRECT_URL,process.env.DATABASE_URL);assert.match(process.env.DROP_FIXTURE_NONCE??"",/^[a-f0-9]{32}$/);
const db=new PrismaClient({datasourceUrl:url.toString()});
const tx=<T>(fn:(t:Prisma.TransactionClient)=>Promise<T>)=>db.$transaction(fn,{isolationLevel:"ReadCommitted",timeout:20000});
const actor={userId:"admin-a",sessionId:"session-a"},scope="AXPT_INSTITUTIONAL" as const;
const keys=["AXPT_DROP_INSTITUTION_PENDING_BYTES","AXPT_DROP_INSTITUTION_PENDING_OBJECTS","AXPT_DROP_AGGREGATE_PENDING_BYTES","AXPT_DROP_AGGREGATE_PENDING_OBJECTS","AXPT_DROP_MAX_BACKLOG_AGE_MS"];
const limits=[1073741824,20,7516192768,200,1209600000] as const;
const reset=()=>keys.forEach((k,i)=>process.env[k]=String(limits[i]));
const decision=(ref:string|null,userId="recipient")=>tx(t=>receptionCapacityDecision(t,ref===null?"FRENCH_WARD":scope,ref,0,0,ref===null?userId:null));
const pending=(ref:string|null=null)=>tx(t=>pendingReception(t,ref));
const issue=(ref:string)=>tx(t=>createInstitutionalGrant(t,actor,parseInstitutionalInvitation({operation:"issue",institutionReference:ref,institutionName:"Fixture "+ref,recipientName:"Fixture Representative",recipientEmail:"recipient@example.invalid",representativeCapacity:"Representative",recognitionBasis:"Synthetic"}),"synthetic-no-login"));
const auth=(g:{link:string})=>"Bearer "+new URL(g.link).hash.slice(1);
const sample=(size=100)=>parseFile({id:randomUUID(),name:"fixture.pdf",size});
let minted=0,count=0;
const mint=async()=>{minted++;return "synthetic-no-provider";};
const reserve=(bearer:string,f:ReturnType<typeof sample>,s:"AXPT_INSTITUTIONAL"|"FRENCH_WARD"=scope)=>tx(async t=>reserveFileInContext(t,await getGrant(t,bearer,s),f,mint));
const pass=(s:string)=>{count++;console.log("PASS "+s);};
async function historical(ref:string|null,age:number){
 const now=Date.now(),started=new Date(now-age),end=new Date(started.getTime()+1000),id=randomUUID(),secret=randomUUID();
 const grant=await db.frenchWardDropGrant.create({data:{id,recipientUserId:"recipient",recipientName:"Synthetic recipient",credentialHash:createHash("sha256").update(secret).digest("hex"),issuedByUserId:actor.userId,issuedAt:new Date(started.getTime()-1000),expiresAt:new Date(end.getTime()+1000),
 ...(ref===null?{}:{receptionScope:scope,verificationMethod:"INVITATION_POSSESSION",institutionReference:ref,institutionName:"Fixture "+ref,representativeCapacity:"Representative",recognitionBasis:"Synthetic",invitedEmail:"recipient@example.invalid"})}});
 const item=sample(123);
 const file=await db.frenchWardDropFile.create({data:{...item,grantId:grant.id,reservedAt:started,tokenExpiresAt:end,storageKey:"french-ward/drop/v1/"+grant.id+"/"+item.id}});
 return file;
}
async function main(){
 assert.deepEqual(await db.$queryRaw`SELECT nonce FROM "DocUxFixture"`,[{nonce:process.env.DROP_FIXTURE_NONCE}]);
 reset();assert.deepEqual(receptionCapacityConfig(),{institutionBytes:1073741824n,institutionObjects:20n,aggregateBytes:7516192768n,aggregateObjects:200n,ageMs:1209600000});assert(!administrativeIntakeEnabled());pass("authorized operating limits and administrator intake denial");
 const a=await issue("FIX-A"),b=await issue("FIX-B");
 const f=sample();await reserve(auth(a),f);
 // Existing active reservation allows replay when no local or global suspension.
 assert.equal(await decision("FIX-A"),"ALLOWED");
 const young=await historical("FIX-B",limits[4]-60000);
 assert.equal(await decision("FIX-B"),"ALLOWED");pass("younger than fourteen days stays available");
 const old=await historical("FIX-A",limits[4]+60000);
 assert.equal(await decision("FIX-A"),"BACKLOG_AGE_SUSPENDED");
 await assert.rejects(issue("FIX-A"),e=>classifyReceptionFailure(e)==="BACKLOG_AGE_SUSPENDED");
 await assert.rejects(reserve(auth(a),sample()),e=>classifyReceptionFailure(e)==="BACKLOG_AGE_SUSPENDED");
 const before=minted;assert.equal((await reserve(auth(a),f)).token,null);assert.equal(minted,before);pass("aged owning institution denies issue and reserve; existing replay cannot mint");
 assert.equal(await decision("FIX-B"),"ALLOWED");await issue("FIX-B");const bFile=sample();await reserve(auth(b),bFile);pass("unrelated institution issues and reserves despite aged foreign obligation");
 assert.equal(await decision(null),"ALLOWED");await reserve("Bearer "+"a".repeat(64),sample(),"FRENCH_WARD");pass("French-Ward reception remains available against institutional backlog");
 const beforePending=await pending();
 const owned=await tx(t=>fileForRecipientRecovery(t,actor,old.id,scope,"FIX-A"));assert.equal(owned.id,old.id);assert(owned.tokenExpiresAt<new Date());assert.equal(owned.receivedAt,null);
 await assert.rejects(tx(t=>fileForRecipientRecovery(t,actor,old.id,scope,"FIX-B")));
 for(const observed of [false,true])assert.equal(await probeDropBlob(owned.storageKey,Date.now()+1000,async()=>observed),observed);
 await assert.rejects(probeDropBlob(owned.storageKey,Date.now()+1000,async()=>{throw Error("synthetic transport ambiguity");}));
 const afterPending=await pending();assert.equal(afterPending.bytes,beforePending.bytes);assert.equal(afterPending.objects,beforePending.objects);
 assert.deepEqual(await db.frenchWardDropFile.findUniqueOrThrow({where:{id:old.id}}),old);
 pass("expired reservation, simulated absent/present/ambiguous provider observations retain custody and exact capacity");
 assert.equal((await pending("FIX-A")).institutionOldest?.getTime(),old.reservedAt.getTime());
 await assert.rejects(db.frenchWardDropFile.update({where:{id:old.id},data:{reservedAt:new Date()}}));
 pass("immutable institutional reservation origination and attribution retained");
 const preReceipt=await pending();
 await tx(async t=>{
   await fileForRecipientRecovery(t,actor,bFile.id,scope,"FIX-B");
   const result=await commitReceiptWithInspection(t,bFile.id,()=>t.frenchWardDropFile.update({where:{id:bFile.id},data:{receivedAt:new Date(),sha256:"c".repeat(64),etag:"synthetic-etag",reconciledByUserId:actor.userId}}));
   assert.equal(result.disposition,"PENDING_SCAN");
 });
 assert.equal((await pending()).bytes,preReceipt.bytes);assert.equal((await pending()).objects,preReceipt.objects);
 pass("synthetic receipt and actual atomic inspection registration remain charged without clearance");
 const p=await pending();process.env[keys[2]]=String(p.bytes);process.env[keys[0]]=String(p.bytes);
 for(const ref of ["FIX-A","FIX-B",null])assert.equal(await decision(ref),"AGGREGATE_CAPACITY_EXHAUSTED");
 reset();process.env[keys[3]]=String(p.objects);process.env[keys[1]]=String(p.objects);
 for(const ref of ["FIX-B",null])assert.equal(await decision(ref),"AGGREGATE_CAPACITY_EXHAUSTED");
 reset();pass("shared aggregate byte and object exhaustion globally enforced");
 await assert.rejects(db.$transaction(t=>receptionCapacityDecision(t,scope,"FIX-B"),{isolationLevel:"Serializable"}));
 process.env[keys[0]]="0";assert.equal(await decision("FIX-B"),"CAPACITY_STATE_UNAVAILABLE");assert.equal(await decision(null),"ALLOWED");reset();
 pass("unreliable transaction or invalid institutional parameters fail closed; accepted FW fallback retained");
 const fwOld=await historical(null,limits[4]+120000);
 assert.equal(await decision(null),"BACKLOG_AGE_SUSPENDED");assert.equal(await decision("FIX-B"),"ALLOWED");
 assert.equal((await pending()).frenchWardOldest?.getTime(),fwOld.reservedAt.getTime());
 assert.equal((await pending("FIX-B")).institutionOldest?.getTime(),young.reservedAt.getTime());
 pass("French-Ward own age control remains local; institutional age clock unaffected");
 const sink:Parameters<typeof withReceptionDiagnostics>[0]=(s,o,c)=>recordReceptionDiagnostic(db,s,o,c);
 await assert.rejects(withReceptionDiagnostics(sink,scope,"issue",()=>issue("FIX-A")),e=>classifyReceptionFailure(e)==="BACKLOG_AGE_SUSPENDED");
 const read=()=>tx(t=>readReceptionDiagnostics(t,actor,scope));
 assert((await read()).some(r=>r.classification==="BACKLOG_AGE_SUSPENDED"&&r.operation==="issue"));
 await assert.rejects(tx(t=>readReceptionDiagnostics(t,{userId:"no-permission",sessionId:"session-no-permission"},scope)));
 assert.deepEqual(await tx(t=>readReceptionDiagnostics(t,actor,"FRENCH_WARD")),[]);
 await db.domainEvent.create({data:{id:"fixture-ordinary",streamType:"CASE",streamId:"synthetic",eventType:"FIXTURE",payload:{}}});
 const general=await db.domainEvent.findMany({where:generalDomainEventWhere});
 assert.deepEqual(general.map(e=>e.id),["fixture-ordinary"]);
 pass("actual diagnostic writer and authorized reader; scope/auth denial and shared general-query exclusion");
 assert.equal(count,12);

 // DROP-02T: actual French-Ward issuance and reservation admission.
 const {issueGrant,openAdminIntake}=await import(
   "../../src/domains/institutions/french-ward/document-drop/server"
 );
 const {revokeScopedGrant}=await import(
   "../../src/domains/institutions/french-ward/document-drop/reception-scope"
 );
 const {resolveFrenchWardReceipt}=await import(
   "../../src/domains/security/document-inspection/registration"
 );
 const {inspectionAllowsRetrieval}=await import(
   "../../src/domains/security/document-inspection/retrieval"
 );

 const operator=actor as Parameters<typeof issueGrant>[1];
 const issueFW=(id:string)=>issueGrant(id,operator);
 const denyAge=(e:unknown)=>classifyReceptionFailure(e)==="BACKLOG_AGE_SUSPENDED";
 let focused=0;
 const fwPass=(id:string)=>{focused++;console.log("PASS "+id);};

 await db.$executeRaw`
   INSERT INTO "User"(id,email)
   VALUES ('recipient-b','recipient-b@example.invalid')
 `;
 await db.$executeRaw`
   INSERT INTO "FrenchWardInstitutionalParticipant"
   VALUES ('recipient-b','Synthetic recipient B','ACTIVE',null,
           CURRENT_TIMESTAMP-interval '1 hour')
 `;

 const legacy="Bearer "+"a".repeat(64);
 await assert.rejects(reserve(legacy,sample(),"FRENCH_WARD"),denyAge);
 await assert.rejects(issueFW("recipient"),denyAge);
 fwPass("FW-L01 overdue recipient suspended");

 assert.equal(await decision(null,"recipient-b"),"ALLOWED");
 const other=await issueFW("recipient-b");
 const otherFile=sample();
 assert((await reserve(auth(other),otherFile,"FRENCH_WARD")).token);
 fwPass("FW-L02 unrelated recipient reservation eligible");

 const otherReplacement=await issueFW("recipient-b");
 assert.notEqual(other.id,otherReplacement.id);
 fwPass("FW-L03 unrelated invitation issuance eligible");

 const historicalGrant=await db.frenchWardDropGrant.findUniqueOrThrow({
   where:{id:fwOld.grantId}
 });
 assert(historicalGrant.expiresAt<new Date());
 assert.equal(historicalGrant.recipientUserId,"recipient");
 await assert.rejects(issueFW("recipient"),denyAge);
 fwPass("FW-L04 replacement cannot reset unresolved backlog");

 const accountingBefore=await pending();
 assert.equal((await tx(t=>revokeScopedGrant(
   t,actor,historicalGrant.id,"FRENCH_WARD"
 ))).count,1);
 const revoked=await db.frenchWardDropGrant.findUniqueOrThrow({
   where:{id:historicalGrant.id}
 });
 assert(revoked.revokedAt);
 assert.equal(revoked.recipientUserId,"recipient");
 assert.deepEqual(await db.frenchWardDropFile.findUniqueOrThrow({
   where:{id:fwOld.id}
 }),fwOld);
 assert.equal((await pending()).bytes,accountingBefore.bytes);
 assert.equal((await pending()).objects,accountingBefore.objects);
 await assert.rejects(issueFW("recipient"),denyAge);
 fwPass("FW-L05 expiration and revocation preserve attribution");

 const repeated=await Promise.allSettled([
   issueFW("recipient"),issueFW("recipient"),issueFW("recipient-b")
 ]);
 for(const result of repeated.slice(0,2)){
   assert(result.status==="rejected"&&denyAge(result.reason));
 }
 assert.equal(repeated[2].status,"fulfilled");
 fwPass("FW-L06 concurrent issuance cannot circumvent suspension");

 assert.equal(await decision("FIX-A"),"BACKLOG_AGE_SUSPENDED");
 assert.equal(await decision("FIX-B"),"ALLOWED");
 fwPass("FW-L07 institution-local age preserved");

 await issue("FIX-B");
 await reserve(auth(b),sample());
 fwPass("FW-L08 FW age does not suspend unrelated institutions");

 const aggregate=await pending();
 process.env[keys[2]]=String(aggregate.bytes);
 process.env[keys[0]]=String(aggregate.bytes);
 for(const id of ["recipient","recipient-b"]){
   assert.equal(await decision(null,id),"AGGREGATE_CAPACITY_EXHAUSTED");
 }
 assert.equal(await decision("FIX-B"),"AGGREGATE_CAPACITY_EXHAUSTED");
 reset();
 process.env[keys[3]]=String(aggregate.objects);
 process.env[keys[1]]=String(aggregate.objects);
 assert.equal(await decision(null,"recipient-b"),"AGGREGATE_CAPACITY_EXHAUSTED");
 reset();
 fwPass("FW-L09 aggregate byte and object limits enforced");

 await assert.rejects(db.$transaction(
   t=>receptionCapacityDecision(t,"FRENCH_WARD",null,0,0,"recipient-b"),
   {isolationLevel:"Serializable"}
 ));
 assert.equal(await tx(t=>receptionCapacityDecision(
   t,"FRENCH_WARD",null,0,0,null
 )),"CAPACITY_STATE_UNAVAILABLE");
 fwPass("FW-L10 unreliable transaction and missing attribution denied");

 const retained=await pending();
 assert.deepEqual(await db.frenchWardDropFile.findUniqueOrThrow({
   where:{id:fwOld.id}
 }),fwOld);
 assert.equal((await tx(t=>pendingReception(
   t,null,"recipient"
 ))).frenchWardRecipientOldest?.getTime(),fwOld.reservedAt.getTime());
 assert.equal((await pending()).bytes,retained.bytes);
 assert.equal((await pending()).objects,retained.objects);
 await assert.rejects(db.frenchWardDropGrant.update({
   where:{id:historicalGrant.id},data:{recipientUserId:"recipient-b"}
 }));
 fwPass("FW-L11 abandoned custody retained and attribution immutable");

 await assert.rejects(issueGrant("recipient-b",{
   userId:"no-permission",sessionId:"session-no-permission"
 } as Parameters<typeof issueGrant>[1]));
 await assert.rejects(openAdminIntake(operator));
 const receipt=await tx(t=>resolveFrenchWardReceipt(t,bFile.id));
 assert.equal(await tx(t=>inspectionAllowsRetrieval(t,receipt)),false);
 assert((await tx(t=>readReceptionDiagnostics(
   t,actor,"FRENCH_WARD"
 ))).some(r=>r.classification==="BACKLOG_AGE_SUSPENDED"));
 fwPass("FW-L12 authorization diagnostics receipt and retrieval preserved");

 assert.equal(focused,12);
 console.log("AXPT_DROP_02T_RECIPIENT_LOCALITY_PASS "+focused);
 console.log("AXPT_DROP_02H_LOCALITY_PASS "+count);
}
main().catch(e=>{console.error("FOCUSED_LOCALITY_FAILED",e instanceof Error?e.message.replace(/[a-f0-9]{64}/gi,"[REDACTED]"):"Unknown");process.exitCode=1;}).finally(()=>db.$disconnect());
