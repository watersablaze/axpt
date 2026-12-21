/* Disposable PostgreSQL only: synthetic inputs; no Blob or real invitations. */
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {PrismaClient,type Prisma} from "@axpt/source-authority-join";
import {getGrant} from "../../src/domains/institutions/french-ward/document-drop/intake-context";
import {createInstitutionalGrant,parseInstitutionalInvitation} from "../../src/domains/institutions/french-ward/document-drop/institutional-reception";
import {reserveFileInContext} from "../../src/domains/institutions/french-ward/document-drop/reservation";
import {parseFile} from "../../src/domains/institutions/french-ward/document-drop/contract";
import {pendingReception,receptionCapacityAllows} from "../../src/domains/institutions/french-ward/document-drop/capacity";
import {recordReceptionDiagnostic,readReceptionDiagnostics,withReceptionDiagnostics} from "../../src/domains/institutions/french-ward/document-drop/diagnostics";
import {classifyReceptionFailure,receptionDenials,type ReceptionDenial,type ReceptionOperation} from "../../src/domains/institutions/french-ward/document-drop/diagnostic-contract";
const url=new URL(process.env.DATABASE_URL??"");
assert.equal(url.protocol,"postgresql:");assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/axpt_drop_01x1_fixture");assert.equal(url.username,"drop_fixture");assert.equal(url.port,process.env.DROP_FIXTURE_PORT);assert.equal(process.env.DIRECT_URL,process.env.DATABASE_URL);assert.match(process.env.DROP_FIXTURE_NONCE??"",/^[a-f0-9]{32}$/);
const db=new PrismaClient({datasourceUrl:url.toString()});
const tx=<T>(fn:(t:Prisma.TransactionClient)=>Promise<T>)=>db.$transaction(fn,{isolationLevel:"ReadCommitted"});
const scope="AXPT_INSTITUTIONAL" as const,actor={userId:"admin-a",sessionId:"session-a"};
const keys=["AXPT_DROP_INSTITUTION_PENDING_BYTES","AXPT_DROP_INSTITUTION_PENDING_OBJECTS","AXPT_DROP_AGGREGATE_PENDING_BYTES","AXPT_DROP_AGGREGATE_PENDING_OBJECTS","AXPT_DROP_MAX_BACKLOG_AGE_MS"];
const config=(b:number|bigint=100000,n=100,ab:number|bigint=1000000,an=1000,age=864000000)=>keys.forEach((k,i)=>process.env[k]=String([b,n,ab,an,age][i]));
const sink:Parameters<typeof withReceptionDiagnostics>[0]=(s,o,c)=>recordReceptionDiagnostic(db,s,o,c);
const run=<T>(op:ReceptionOperation,work:(observe:(code:ReceptionDenial)=>void)=>Promise<T>)=>withReceptionDiagnostics(sink,scope,op,work);
const read=()=>tx(t=>readReceptionDiagnostics(t,actor,scope));
const issue=()=>tx(t=>createInstitutionalGrant(t,actor,parseInstitutionalInvitation({operation:"issue",institutionReference:"FIX-X",institutionName:"Fixture X",recipientName:"Synthetic Representative",recipientEmail:"recipient@example.invalid",representativeCapacity:"Representative",recognitionBasis:"Synthetic"}),"synthetic-no-login"));
const item=(size=100)=>parseFile({id:randomUUID(),name:"fixture.pdf",size});
let minted=0,count=0;const mint=async()=>{minted++;return "SYNTHETIC_PROVIDER_TOKEN_NOT_FOR_LOG";};
const pass=(s:string)=>{count++;console.log("PASS "+s);};
async function deny(code:ReceptionDenial,work:()=>Promise<unknown>){
 await assert.rejects(work,e=>classifyReceptionFailure(e)===code);
 assert((await read()).some(r=>r.classification===code));pass(code);
}
async function main(){
 assert.deepEqual(await db.$queryRaw`SELECT nonce FROM "DocUxFixture"`,[{nonce:process.env.DROP_FIXTURE_NONCE}]);
 config();const grant=await issue();const secret=new URL(grant.link).hash.slice(1),auth="Bearer "+secret;
 const first=item();
 const reserve=(f:ReturnType<typeof item>)=>run("reserve",observe=>tx(async t=>reserveFileInContext(t,await getGrant(t,auth,scope),f,mint,observe)));
 await reserve(first);assert.equal(minted,1);
 await deny("INVITATION_STANDING_DENIED",()=>run("check",()=>tx(t=>getGrant(t,"Bearer "+"z".repeat(64),scope))));
 config(100,100);await deny("INSTITUTION_CAPACITY_EXHAUSTED",()=>reserve(item(1)));
 const original=await db.frenchWardDropFile.findUniqueOrThrow({where:{id:first.id}});
 const replay=await reserve(first);assert.equal(replay.token,null);assert.equal(minted,1);
 const unchanged=await db.frenchWardDropFile.findUniqueOrThrow({where:{id:first.id}});assert.equal(unchanged.reservedAt.getTime(),original.reservedAt.getTime());assert.equal(unchanged.tokenExpiresAt.getTime(),original.tokenExpiresAt.getTime());pass("recovery-only observation keeps original reservation and token clock");
 const pending=await tx(t=>pendingReception(t,null));
 config(100,100,pending.bytes,1000);await deny("AGGREGATE_CAPACITY_EXHAUSTED",()=>run("issue",issue));
 config(100000,100,1000000,1000,1);await deny("BACKLOG_AGE_SUSPENDED",()=>reserve(item(1)));
 keys.forEach(k=>delete process.env[k]);await deny("CAPACITY_STATE_UNAVAILABLE",()=>run("issue",issue));assert.equal(await tx(t=>receptionCapacityAllows(t,"FRENCH_WARD",null)),true);pass("legacy French-Ward configuration fallback unchanged");
 config();const rawError=new Error("https://private.invalid/"+secret+" SYNTHETIC_DOCUMENT_PAYLOAD");
 await assert.rejects(run("finalize",async()=>{throw rawError;}),e=>e===rawError);
 await assert.rejects(run("reserve",()=>db.$transaction(t=>receptionCapacityAllows(t,scope,"FIX-X"),{isolationLevel:"Serializable"})));
 assert((await read()).some(r=>r.classification==="CAPACITY_STATE_UNAVAILABLE"&&r.operation==="reserve"));pass("unreliable transaction state classified without changing rejection");
 const all=await read();assert.deepEqual(new Set(all.map(r=>r.classification)),new Set(receptionDenials));pass("authorized recovery operator reads all five durable classifications");
 for(const bad of [{userId:"admin-a"},{userId:"admin-a",sessionId:"session-b"},{userId:"admin-a",sessionId:"session-expired"},{userId:"admin-a",sessionId:"session-invalidated"},{userId:"no-admin",sessionId:"session-no-admin"},{userId:"no-permission",sessionId:"session-no-permission"},{userId:"revoked-admin",sessionId:"session-revoked"}])await assert.rejects(tx(t=>readReceptionDiagnostics(t,bad,scope)));
 pass("diagnostic read requires active bound administrative session and permission");
 assert.deepEqual(await tx(t=>readReceptionDiagnostics(t,actor,"FRENCH_WARD")),[]);
 await recordReceptionDiagnostic(db,"FRENCH_WARD","reconcile","CAPACITY_STATE_UNAVAILABLE");
 assert.equal((await tx(t=>readReceptionDiagnostics(t,actor,"FRENCH_WARD"))).length,1);assert(!(await read()).some(r=>r.operation==="reconcile"));pass("diagnostic streams remain scope isolated");
 const rows=await db.domainEvent.findMany({where:{streamType:"DOCUMENT_RECEPTION_DIAGNOSTIC"}});
 for(const r of rows){assert.deepEqual(Object.keys(r.payload as object),["operation"]);assert.equal(r.metadata,null);assert(r.processedAt);assert(receptionDenials.includes(r.eventType as ReceptionDenial));}
 const serialized=JSON.stringify(rows);for(const forbidden of [secret,"Bearer ","private.invalid","SYNTHETIC_DOCUMENT_PAYLOAD","SYNTHETIC_PROVIDER_TOKEN","recipient@example.invalid","fixture.pdf",first.id,"FIX-X","admin-a"])assert(!serialized.includes(forbidden));
 pass("persisted fields exclude credentials, URLs, contents and identities");
 const before=await db.domainEvent.count();await recordReceptionDiagnostic(db,scope,"check","INVITATION_STANDING_DENIED");await recordReceptionDiagnostic(db,scope,"check","INVITATION_STANDING_DENIED");const after=await db.domainEvent.count();assert(after<=before+1);pass("duplicate observations coalesce in the same time interval");
 const broken=async()=>{throw rawError;},warn=console.warn;let warning="";
 console.warn=(...args)=>{warning+=args.join(" ");};
 try{await assert.rejects(withReceptionDiagnostics(broken,scope,"finalize",async()=>{throw rawError;}),e=>e===rawError);
 assert.equal(await withReceptionDiagnostics(broken,scope,"reserve",async observe=>{observe("BACKLOG_AGE_SUSPENDED");return "recovery-only";}),"recovery-only");}finally{console.warn=warn;}
 assert(!warning.includes(secret));assert(!warning.includes("private.invalid"));pass("logging failure preserves original rejection and recovery response; fallback is sanitized");
 console.log("AXPT_DROP_01X1_DB_PASS "+count);
}
main().catch(e=>{console.error("FOCUSED_DIAGNOSTIC_TEST_FAILED",e instanceof Error?e.name:"Unknown");process.exitCode=1;}).finally(()=>db.$disconnect());
