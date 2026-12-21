/* Focused 02A: actual handlers and shared queries against disposable PostgreSQL.
 * Only unrelated model reads and route principal resolution are fixture seams.
 * Dedicated diagnostic authorization uses actual lockOperator + database.
 */
import assert from "node:assert/strict";
import { PrismaClient } from "@axpt/source-authority-join";
import { readReceptionDiagnostics, recordReceptionDiagnostic } from "../../src/domains/institutions/french-ward/document-drop/diagnostics";
import { receptionDenials } from "../../src/domains/institutions/french-ward/document-drop/diagnostic-contract";

const url=new URL(process.env.DATABASE_URL??"");
assert.equal(url.protocol,"postgresql:");
assert.equal(url.hostname,"127.0.0.1");
assert.equal(url.pathname,"/axpt_drop_02a_fixture");
assert.equal(url.username,"drop_fixture");
assert.equal(url.port,process.env.DROP_FIXTURE_PORT);
assert.equal(process.env.DIRECT_URL,process.env.DATABASE_URL);
assert.match(process.env.DROP_FIXTURE_NONCE??"",/^[a-f0-9]{32}$/);
const db=new PrismaClient({datasourceUrl:url.toString()});
const stream="DOCUMENT_RECEPTION_DIAGNOSTIC";
const marker="SYNTHETIC_RESTRICTED_ONLY";
const actor={userId:"admin-a",sessionId:"session-a"};
const ordinaryCase="synthetic-ordinary-case";
let principal: typeof actor|null=actor;
let checks=0;
const pass=(s:string)=>{checks++;console.log("PASS "+s);};
const noLeak=(v:unknown)=>{
 const s=JSON.stringify(v);
 for(const word of [stream,marker,"diag-fixture-", "drop-diag:",...receptionDenials])assert(!s.includes(word),"Restricted observation in general result");
};
// Actual event and incident reads and mutations go to PostgreSQL. Other
// domain models are deliberately empty (except one ordinary reconciliation case).
const empty=async()=>[];
const zero=async()=>0;
const fixture={
 domainEvent:db.domainEvent,activeIncident:db.activeIncident,
 caseReadModel:{findMany:async()=>[{id:ordinaryCase,caseId:ordinaryCase,expectedAmount:100}]},
 notificationReadModel:{findMany:empty,create:async()=>{throw Error("Unexpected notification projection");}},
 escrow:{findMany:empty},case:{count:zero,findUnique:async()=>null},
 gate:{count:zero},artifact:{count:zero},incidentActionLog:{findMany:empty},
 transactionDossier:{findMany:empty},transactionDossierEvent:{findMany:empty},
};
const Module=require("node:module") as { _load:(...args:any[])=>any };
const originalLoad=Module._load;
let dbSeams=0,principalSeams=0;
Module._load=function(this:unknown,...args:any[]){
 const name=String(args[0]);
 if(name==="@/lib/prisma"||/\/src\/lib\/prisma(?:\.ts)?$/.test(name)){dbSeams++;return {prisma:fixture};}
 if(name==="@/domains/auth/getPrincipal"||/\/src\/domains\/auth\/getPrincipal(?:\.ts)?$/.test(name)){principalSeams++;return {getPrincipal:async()=>principal};}
 if(name==="server-only")return {};
 return originalLoad.apply(this,args);
};
const json=async(fn:()=>Promise<Response>)=>{const r=await fn();assert.equal(r.status,200);return r.json();};
const withoutClock=(v:any)=>{const copy=JSON.parse(JSON.stringify(v));delete copy.generatedAt;if(copy.state)delete copy.state.generatedAt;return copy;};
const seed=async(id:string,streamType:string,eventType:string,at:Date,streamId=ordinaryCase,payload:object={},pending=false)=>{
 await db.domainEvent.create({data:{id,streamType,streamId,eventType,payload,occurredAt:at,createdAt:at,processedAt:pending?null:at}});
};
async function main(){
 assert.deepEqual(await db.$queryRaw`SELECT nonce FROM "DocUxFixture"`,[{nonce:process.env.DROP_FIXTURE_NONCE}]);
 const events=require("../../app/api/admin/events/route").GET;
 const sse=require("../../app/api/admin/events/stream/route").GET;
 const feed=require("../../app/api/admin/command-center-feed/route").GET;
 const snapshot=require("../../app/api/admin/system-snapshot/route").GET;
 const operational=require("../../app/api/admin/control-center/operational-state/route").GET;
 const incidents=require("../../app/api/admin/control-center/incidents/route").GET;
 const sync=require("../../app/api/admin/control-center/incidents/sync/route").POST;
 const ledger=require("../../app/api/admin/escrow-ledger/route").GET;
 const reconciliation=require("../../app/api/admin/reconciliation/route").GET;
 const timeline=require("../../src/domains/control-center/getTimelineFeed").getTimelineFeed;
 const active=require("../../src/domains/control-center/getActiveIncidents").getActiveIncidents;
 const dispatch=require("../../src/core/events/eventDispatcher").dispatchDomainEvents;
 const royalStream=require("../../src/domains/instruments/access/komaasRoyalIntroductionContract").KOMAAS_ROYAL_INTRODUCTION_STREAM as string;
 assert.equal(typeof royalStream,"string");assert(dbSeams>0&&principalSeams>0);
 // Ordinary baseline includes enough rows to exercise pagination and prior
 // royal-introduction exclusion. All events are within the incident window.
 const start=Date.now()-120000;
 for(let i=0;i<45;i++)await seed("ordinary-"+i,"CASE",i===44?"ESCROW_MISMATCH":"FIXTURE_ORDINARY",new Date(start+i*10),ordinaryCase,{amount:i===44?100:0});
 await seed("ordinary-royal",royalStream,"FIXTURE_ROYAL",new Date(start+500),"synthetic-royal");
 const incident={incidentKey:"ordinary-materialized",title:"Ordinary incident",detail:"Synthetic ordinary",severity:"WARNING",streamType:"CASE",openedAt:new Date(start),latestAt:new Date(start)};
 await db.activeIncident.create({data:incident});
 const readers=[["events",events],["command-center-feed",feed],["system-snapshot",snapshot],["operational-state",operational],["incidents",incidents],["escrow-ledger",ledger],["reconciliation",reconciliation]] as const;
 const baseline=new Map<string,any>();
 for(const [name,fn] of readers){const result=await json(fn);baseline.set(name,withoutClock(result));}
 const raw=baseline.get("events").events;assert.equal(raw.length,40);assert.equal(raw[0].id,"ordinary-royal");
 const cmd=baseline.get("command-center-feed").events;assert.equal(cmd.length,20);assert(!cmd.some((e:any)=>e.streamType===royalStream));assert.equal(cmd[0].id,"ordinary-44");
 assert.equal(baseline.get("system-snapshot").events.length,20);
 assert.equal(baseline.get("reconciliation")[0].actual,100);
 assert.equal(baseline.get("escrow-ledger")[0].events[0].amount,100);
 assert(baseline.get("operational-state").state.incidents.some((x:any)=>x.id==="ordinary-materialized"));
 const baseTimeline=await timeline(),baseActive=await active();
 const baseSync=await json(sync);assert.equal(baseSync.ok,true);assert(baseSync.synced>0,"Ordinary incident fixture must exercise derivation");
 // The ordinary sync may persist derived entries; compare post-sync baselines.
 baseline.set("operational-state",withoutClock(await json(operational)));
 baseline.set("incidents",withoutClock(await json(incidents)));
 const syncedActive=await active();
 // Real writer and dedicated reader: all five classifications and second scope.
 for(const code of receptionDenials)await recordReceptionDiagnostic(db,"AXPT_INSTITUTIONAL","check",code);
 await recordReceptionDiagnostic(db,"FRENCH_WARD","reconcile","CAPACITY_STATE_UNAVAILABLE");
 const dedicated=()=>db.$transaction(tx=>readReceptionDiagnostics(tx,actor,"AXPT_INSTITUTIONAL"));
 assert.deepEqual(new Set((await dedicated()).map(x=>x.classification)),new Set(receptionDenials));
 pass("competent recovery operator retains all five classifications");
 const other=await db.$transaction(tx=>readReceptionDiagnostics(tx,actor,"FRENCH_WARD"));
 assert.equal(other.length,1);assert.equal(other[0].operation,"reconcile");assert(!(await dedicated()).some(x=>x.operation==="reconcile"));
 for(const bad of [{userId:"admin-a"},{userId:"admin-a",sessionId:"session-b"},{userId:"admin-a",sessionId:"session-expired"},{userId:"admin-a",sessionId:"session-invalidated"},{userId:"no-admin",sessionId:"session-no-admin"},{userId:"no-permission",sessionId:"session-no-permission"},{userId:"revoked-admin",sessionId:"session-revoked"}])await assert.rejects(db.$transaction(tx=>readReceptionDiagnostics(tx,bad,"AXPT_INSTITUTIONAL")));
 pass("dedicated authorization negatives and scope isolation");
 // More restricted rows than every general query budget, plus a deliberately
 // malformed ordinary-looking type on restricted stream: must never aggregate.
 await db.domainEvent.createMany({data:Array.from({length:205},(_,i)=>({id:"diag-fixture-"+i,streamType:stream,streamId:"SYNTHETIC_RESTRICTED_ONLY",eventType:"INVITATION_STANDING_DENIED",payload:{operation:"check",marker},occurredAt:new Date(start+1000+i),createdAt:new Date(start+1000+i),processedAt:new Date(start+1000+i)}))});
 await seed("diag-fixture-collision",stream,"ESCROW_MISMATCH",new Date(start+2000),ordinaryCase,{amount:999,marker});
 await db.activeIncident.create({data:{...incident,incidentKey:"diag-fixture-materialized",streamType:stream,title:marker,detail:marker,latestAt:new Date(start+3000)}});
 for(const [name,fn] of readers){
   const result=await json(fn);noLeak(result);
   assert.deepEqual(withoutClock(result),baseline.get(name),name+" changed under restricted fixture pressure");
   pass("actual "+name+" ordinary response unchanged under mixed events");
 }
 const t=await timeline();noLeak(t);assert.deepEqual(t,baseTimeline);pass("shared getTimelineFeed ordering and pagination preserved");
 const a=await active();noLeak(a);assert.deepEqual(a,syncedActive);assert(baseActive.some((x:any)=>x.id==="ordinary-materialized"));pass("shared getActiveIncidents excludes materialized restricted observations before aggregation");
 const afterSync=await json(sync);noLeak(afterSync);
 assert.equal(afterSync.synced,baseSync.synced);
 assert.deepEqual(afterSync.incidents.map((x:any)=>x.incidentKey),baseSync.incidents.map((x:any)=>x.incidentKey));
 assert.equal(await db.activeIncident.count({where:{streamType:stream}}),1);
 pass("actual incident sync does not create restricted projection");
 principal=null;assert.equal((await operational()).status,401);principal=actor;pass("operational-state existing missing-principal denial");
 // Two successive polls, with restricted rows beyond take=20 before ordinary.
 const controller=new AbortController();
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 try{
   const at=Date.now()-300;
   await db.domainEvent.createMany({data:Array.from({length:25},(_,i)=>({id:"diag-fixture-sse-"+i,streamType:stream,streamId:"SYNTHETIC_RESTRICTED_ONLY",eventType:"INVITATION_STANDING_DENIED",payload:{marker},occurredAt:new Date(at+i),processedAt:new Date(at+i)}))});
   await seed("ordinary-sse-one","CASE","FIXTURE_ORDINARY",new Date(at+50));
   const response:Response=await sse(new Request("http://127.0.0.1/api/admin/events/stream",{signal:controller.signal}));
   assert.equal(response.headers.get("content-type"),"text/event-stream");assert.equal(response.headers.get("cache-control"),"no-cache");
   reader=response.body!.getReader();
   async function nextOrdinary(id:string){
     const deadline=Date.now()+10000;
     while(Date.now()<deadline){
       let timer:ReturnType<typeof setTimeout>|undefined;
       const result=await Promise.race([reader!.read(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("SSE timeout")),Math.max(1,deadline-Date.now()));})]).finally(()=>{if(timer)clearTimeout(timer);});
       assert(!result.done);
       const chunk=new TextDecoder().decode(result.value);assert(chunk.startsWith("data: "));
       const event=JSON.parse(chunk.slice(6));noLeak(event);
       if(event.id===id)return;
     }
     throw Error("Ordinary SSE event missing");
   }
   await nextOrdinary("ordinary-sse-one");
   await seed("diag-fixture-sse-next",stream,"BACKLOG_AGE_SUSPENDED",new Date(), "SYNTHETIC_RESTRICTED_ONLY",{marker});
   await seed("ordinary-sse-two","CASE","FIXTURE_ORDINARY",new Date(Date.now()+1));
   await nextOrdinary("ordinary-sse-two");
   pass("actual SSE two polls preserve ordinary delivery and exclude restricted events before cursor and limit");
 }finally{controller.abort();if(reader)await reader.cancel().catch(()=>{});}
 await seed("ordinary-pending","CASE","FIXTURE_ORDINARY",new Date(),ordinaryCase,{},true);
 await seed("diag-fixture-pending",stream,"CASE_CREATED",new Date(),ordinaryCase,{marker},true);
 assert.equal((await dispatch(50)).processed,1);
 assert((await db.domainEvent.findUniqueOrThrow({where:{id:"ordinary-pending"}})).processedAt);
 assert.equal((await db.domainEvent.findUniqueOrThrow({where:{id:"diag-fixture-pending"}})).processedAt,null);
 pass("dispatcher projects ordinary pending event without touching restricted pending event");
 assert.equal(checks,15);
 console.log("AXPT_DROP_02A_FOCUSED_PASS "+checks);
}
main().catch(e=>{console.error("FOCUSED_EVENT_CONTAINMENT_FAILED",e instanceof Error?e.message:"Unknown");process.exitCode=1;}).finally(async()=>{Module._load=originalLoad;await db.$disconnect();});
