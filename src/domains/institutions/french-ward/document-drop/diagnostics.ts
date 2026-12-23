import type { Prisma, PrismaClient } from "@axpt/source-authority-join";
import type { ReceptionScope } from "./contract";
import { lockOperator,type IntakeActor } from "./intake-context";
import { classifyReceptionFailure,isReceptionDenial,isReceptionOperation,receptionDenials,type ReceptionDenial,type ReceptionOperation } from "./diagnostic-contract";

const streamType="DOCUMENT_RECEPTION_DIAGNOSTIC";
const bucketMs=300_000;
type DB=Pick<PrismaClient,"$transaction">;
type Sink=(scope:ReceptionScope,operation:ReceptionOperation,code:ReceptionDenial)=>Promise<void>;

// No request, actor, institution reference, error text, file or provider data
// enters this event. Coalesce identical scope/operation/code per five minutes.
// processedAt marks an observation, not a domain event awaiting dispatch.
export async function recordReceptionDiagnostic(db:DB,scope:ReceptionScope,operation:ReceptionOperation,code:ReceptionDenial) {
  if((scope!=="FRENCH_WARD"&&scope!=="AXPT_INSTITUTIONAL")||!isReceptionOperation(operation)||!isReceptionDenial(code))return;
  const now=new Date(),bucket=Math.floor(now.getTime()/bucketMs);
  await db.$transaction(async tx=>{
    await tx.domainEvent.createMany({data:[{
      id:"drop-diag:"+scope+":"+operation+":"+code+":"+bucket,
      streamType,streamId:scope,eventType:code,payload:{operation},occurredAt:now,processedAt:now,
    }],skipDuplicates:true});
  },{maxWait:500,timeout:1500});
}

// Reporting follows the completed or rolled-back custody transaction.
// A diagnostic sink failure cannot change an admission or HTTP outcome.
export async function withReceptionDiagnostics<T>(sink:Sink,scope:ReceptionScope,operation:ReceptionOperation,work:(observe:(code:ReceptionDenial)=>void)=>Promise<T>):Promise<T> {
  let observed:ReceptionDenial|undefined;
  const report=async(code:ReceptionDenial)=>{
    try{await sink(scope,operation,code);}catch{
      // Fixed text only, never the driver exception or original request.
      try{console.warn("DOCUMENT_RECEPTION_DIAGNOSTIC_WRITE_UNAVAILABLE");}catch{}
    }
  };
  let result:T;
  try{result=await work(code=>{observed=code;});}
  catch(error){await report(classifyReceptionFailure(error));throw error;}
  if(observed)await report(observed);
  return result;
}

// Same active session and SYSTEM_MANAGE_AUTH boundary as custody recovery.
// No unrestricted event query or raw JSON is exposed to the inbox.
export async function readReceptionDiagnostics(tx:Prisma.TransactionClient,actor:IntakeActor,scope:ReceptionScope) {
  await lockOperator(tx,actor);
  if(scope!=="FRENCH_WARD"&&scope!=="AXPT_INSTITUTIONAL")throw Error("Access unavailable");
  const rows=await tx.domainEvent.findMany({
    where:{streamType,streamId:scope,eventType:{in:[...receptionDenials]}},
    orderBy:[{occurredAt:"desc"},{id:"desc"}],take:25,
    select:{eventType:true,occurredAt:true,payload:true},
  });
  return rows.flatMap(row=>{
    const payload=row.payload;
    const operation=payload&&typeof payload==="object"&&!Array.isArray(payload)?payload.operation:null;
    return isReceptionDenial(row.eventType)&&isReceptionOperation(operation)
      ?[{classification:row.eventType,operation,occurredAt:row.occurredAt}]:[];
  });
}
