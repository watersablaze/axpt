import { validateReceipt,type Receipt } from './contract';
import type { Outcome } from './outcome';
import type { runInspectionOnce } from './worker';

type Client=Parameters<typeof runInspectionOnce>[0];
type Claim=NonNullable<Awaited<ReturnType<Client['claim']>>>;

const WORKER_ID='axpt-document-inspector-01';
const MAX_RESPONSE=32768;

type Obj=Record<string,unknown>;

function object(value:unknown):Obj {
  if(!value||typeof value!=='object'||Array.isArray(value))
    throw Error('INVALID_CONTROL_RESPONSE');
  return value as Obj;
}

function text(value:unknown,max:number):string {
  if(typeof value!=='string'||!value.length||value.length>max)
    throw Error('INVALID_CONTROL_RESPONSE');
  return value;
}

function uuid(value:unknown):string {
  const v=text(value,36);
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v))
    throw Error('INVALID_CONTROL_RESPONSE');
  return v;
}

function date(value:unknown):Date {
  const raw=text(value,40);
  const parsed=new Date(raw);
  if(!Number.isFinite(parsed.getTime())||
     parsed.toISOString()!==raw)
    throw Error('INVALID_CONTROL_RESPONSE');
  return parsed;
}

async function readResponse(response:Response){
  const declared=response.headers.get('content-length');
  if(declared!==null&&
     (!/^\d+$/.test(declared)||Number(declared)>MAX_RESPONSE)){
    await response.body?.cancel();
    throw Error('CONTROL_RESPONSE_LIMIT');
  }

  const reader=response.body?.getReader();
  if(!reader)throw Error('INVALID_CONTROL_RESPONSE');

  const chunks:Uint8Array[]=[];
  let size=0;

  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>MAX_RESPONSE)
        throw Error('CONTROL_RESPONSE_LIMIT');
      chunks.push(value);
    }

    const bytes=new Uint8Array(size);
    let offset=0;
    for(const chunk of chunks){
      bytes.set(chunk,offset);
      offset+=chunk.byteLength;
    }

    return object(JSON.parse(
      new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    ));
  }finally{
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

function parseClaim(value:unknown):Claim|null {
  if(value===null)return null;

  const c=object(value);
  const r=object(c.receipt);
  const o=object(r.origin);

  if(c.workerId!==WORKER_ID||
     typeof c.attempt!=='number'||
     !Number.isSafeInteger(c.attempt)||
     c.attempt<1||c.attempt>3||
     typeof c.validUntil!=='number'||
     !Number.isSafeInteger(c.validUntil)||
     r.sourceDomain!=='FRENCH_WARD_DROP'||
     typeof r.byteLength!=='number')
    throw Error('INVALID_CONTROL_RESPONSE');

  let origin:Receipt['origin'];

  if(o.kind==='ADMINISTRATIVE'){
    origin={
      kind:'ADMINISTRATIVE',
      principalId:text(o.principalId,256)
    };
  }else if(o.kind==='RECIPIENT_GRANT'){
    origin={
      kind:'RECIPIENT_GRANT',
      principalId:text(o.principalId,256),
      grantId:text(o.grantId,256)
    };
  }else throw Error('INVALID_CONTROL_RESPONSE');

  const receipt:Receipt={
    sourceDomain:'FRENCH_WARD_DROP',
    receiptId:text(r.receiptId,256),
    origin,
    storageKey:text(r.storageKey,2048),
    sha256:text(r.sha256,64),
    etag:text(r.etag,256),
    byteLength:r.byteLength,
    mediaType:text(r.mediaType,128),
    receivedAt:date(r.receivedAt)
  };

  validateReceipt(receipt);

  return {
    inspectionId:uuid(c.inspectionId),
    leaseId:uuid(c.leaseId),
    attempt:c.attempt,
    workerId:WORKER_ID,
    receipt,
    leaseExpiresAt:date(c.leaseExpiresAt),
    presignedUrl:text(c.presignedUrl,8192),
    validUntil:c.validUntil
  };
}

export function createInspectionMachineClient(
  config:{
    controlOrigin:string;
    secret:string;
  },
  fetcher:typeof fetch=fetch
):Client {
  const origin=new URL(config.controlOrigin);

  if(origin.protocol!=='https:'||
     origin.username||origin.password||
     origin.search||origin.hash||
     origin.pathname!=='/'||
     origin.port)
    throw Error('INVALID_CONTROL_ORIGIN');

  if(!/^[a-f0-9]{64}$/.test(config.secret)||
     new Set(config.secret).size<8)
    throw Error('INVALID_MACHINE_CREDENTIAL');

  const authorization='Bearer '+config.secret;

  async function post(
    action:'claim'|'complete',
    payload:unknown
  ){
    const url=new URL(
      '/api/internal/document-inspection/'+action,
      origin.origin
    );

    try{
      const response=await fetcher(url,{
        method:'POST',
        redirect:'error',
        cache:'no-store',
        signal:AbortSignal.timeout(65000),
        headers:{
          authorization,
          'Content-Type':'application/json',
          'Accept':'application/json'
        },
        body:JSON.stringify(payload)
      });

      if(response.redirected||response.status!==200){
        await response.body?.cancel();
        throw Error('CONTROL_REQUEST_REJECTED');
      }

      if(!/^application\/json(?:;|$)/i.test(
        response.headers.get('content-type')||''
      )){
        await response.body?.cancel();
        throw Error('INVALID_CONTROL_RESPONSE');
      }

      return await readResponse(response);
    }catch{
      // Never propagate URLs, credentials or response bodies.
      throw Error('CONTROL_TRANSPORT_FAILED');
    }
  }

  return {
    async claim(){
      const response=await post('claim',{});
      return parseClaim(response.claim);
    },

    async complete(claim,outcome:Outcome){
      if(claim.workerId!==WORKER_ID)
        throw Error('INVALID_WORKER_IDENTITY');

      const response=await post('complete',{
        inspectionId:claim.inspectionId,
        attempt:claim.attempt,
        leaseId:claim.leaseId,
        outcome
      });

      const result=object(response.result);

      if(result.disposition!==outcome.disposition)
        throw Error('INVALID_COMPLETION_ACKNOWLEDGEMENT');

      return {
        eventId:uuid(result.eventId),
        disposition:outcome.disposition
      };
    }
  };
}
