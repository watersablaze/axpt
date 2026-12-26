import { authenticateInspectionMachine } from './machine-auth';
import type { Outcome } from './outcome';

const MAX_BODY=8192;

const headers={
  'Cache-Control':'private, no-store, max-age=0',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer'
};

export function reply(body:unknown,status=200){
  return Response.json(body,{status,headers});
}

class RequestError extends Error {
  readonly status:number;

  constructor(status:number){
    super('Invalid inspection request');
    this.status=status;
  }
}

type Obj=Record<string,unknown>;

function object(value:unknown):Obj {
  if(!value||typeof value!=='object'||Array.isArray(value))
    throw new RequestError(400);
  return value as Obj;
}

function exact(value:unknown,keys:string[]):Obj {
  const v=object(value);
  if(Object.keys(v).length!==keys.length||
     !keys.every(k=>Object.hasOwn(v,k)))
    throw new RequestError(400);
  return v;
}

function string(value:unknown,max:number):string {
  if(typeof value!=='string'||!value.length||value.length>max)
    throw new RequestError(400);
  return value;
}

function integer(value:unknown,min:number,max:number):number {
  if(typeof value!=='number'||!Number.isSafeInteger(value)||
     value<min||value>max)throw new RequestError(400);
  return value;
}

function uuid(value:unknown):string {
  const v=string(value,36);
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v))
    throw new RequestError(400);
  return v;
}

function hash(value:unknown):string {
  const v=string(value,64);
  if(!/^[a-f0-9]{64}$/.test(v))throw new RequestError(400);
  return v;
}

async function readBody(request:Request):Promise<unknown>{
  const type=request.headers.get('content-type')||'';
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type))
    throw new RequestError(415);

  const length=request.headers.get('content-length');
  if(length!==null){
    if(!/^\d+$/.test(length))throw new RequestError(400);
    if(Number(length)>MAX_BODY)throw new RequestError(413);
  }

  const reader=request.body?.getReader();
  if(!reader)throw new RequestError(400);

  const chunks:Uint8Array[]=[];
  let size=0;
  const stop=AbortSignal.timeout(5000);
  const abort=()=>{void reader.cancel().catch(()=>{});};

  stop.addEventListener('abort',abort,{once:true});

  try{
    for(;;){
      if(stop.aborted)throw new RequestError(408);
      const {done,value}=await reader.read();
      if(stop.aborted)throw new RequestError(408);
      if(done)break;
      size+=value.byteLength;
      if(size>MAX_BODY)throw new RequestError(413);
      chunks.push(value);
    }

    if(length!==null&&Number(length)!==size)
      throw new RequestError(400);

    const bytes=new Uint8Array(size);
    let offset=0;
    for(const chunk of chunks){
      bytes.set(chunk,offset);
      offset+=chunk.byteLength;
    }

    try{
      return JSON.parse(
        new TextDecoder('utf-8',{fatal:true}).decode(bytes)
      );
    }catch{
      throw new RequestError(400);
    }
  }finally{
    stop.removeEventListener('abort',abort);
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

export function parseCompletion(value:unknown){
  const root=exact(value,[
    'inspectionId','attempt','leaseId','outcome'
  ]);

  const raw=object(root.outcome);
  const disposition=string(raw.disposition,32);
  const reason=string(raw.reason,80);

  if(!/^[A-Z0-9_]+$/.test(reason))
    throw new RequestError(400);

  let outcome:Outcome;

  if(disposition==='SCAN_FAILED'||disposition==='INTEGRITY_FAILED'){
    exact(raw,['disposition','reason']);
    outcome={disposition,reason};
  }else if(
    disposition==='SCAN_PASSED'||
    disposition==='THREAT_DETECTED'||
    disposition==='UNSCANNABLE'
  ){
    exact(raw,['disposition','reason','observed','scanner']);

    const observed=exact(raw.observed,[
      'sha256','etag','byteLength','mediaType'
    ]);

    const scanner=exact(raw.scanner,[
      'engine','definitions','definitionVersions',
      'dailyBuiltAt','signatureVerified','policy'
    ]);

    const definitions=exact(scanner.definitions,[
      'main','daily','bytecode'
    ]);

    const versions=exact(scanner.definitionVersions,[
      'main','daily','bytecode'
    ]);

    if(scanner.signatureVerified!==true)
      throw new RequestError(400);

    outcome={
      disposition,reason,
      observed:{
        sha256:hash(observed.sha256),
        etag:string(observed.etag,256),
        byteLength:integer(observed.byteLength,1,250*1024*1024),
        mediaType:string(observed.mediaType,128)
      },
      scanner:{
        engine:string(scanner.engine,64),
        definitions:{
          main:hash(definitions.main),
          daily:hash(definitions.daily),
          bytecode:hash(definitions.bytecode)
        },
        definitionVersions:{
          main:integer(versions.main,1,Number.MAX_SAFE_INTEGER),
          daily:integer(versions.daily,1,Number.MAX_SAFE_INTEGER),
          bytecode:integer(versions.bytecode,1,Number.MAX_SAFE_INTEGER)
        },
        dailyBuiltAt:string(scanner.dailyBuiltAt,64),
        signatureVerified:true,
        policy:string(scanner.policy,80)
      }
    };
  }else{
    throw new RequestError(400);
  }

  return {
    inspectionId:uuid(root.inspectionId),
    attempt:integer(root.attempt,1,3),
    leaseId:uuid(root.leaseId),
    outcome
  };
}

export type Completion=ReturnType<typeof parseCompletion>;

export async function handleClaim(
  request:Request,
  execute:(workerId:string)=>Promise<unknown>
){
  const machine=authenticateInspectionMachine(
    request.headers.get('authorization')
  );
  if(!machine)return reply({error:'Unauthorized'},401);

  try{
    exact(await readBody(request),[]);
    const claim=await execute(machine.workerId);
    return reply({claim});
  }catch(error){
    if(error instanceof RequestError)
      return reply({error:'Invalid request'},error.status);
    return reply({error:'Inspection unavailable'},503);
  }
}

export async function handleCompletion(
  request:Request,
  execute:(workerId:string,input:Completion)=>Promise<unknown>
){
  const machine=authenticateInspectionMachine(
    request.headers.get('authorization')
  );
  if(!machine)return reply({error:'Unauthorized'},401);

  try{
    const input=parseCompletion(await readBody(request));
    const result=await execute(machine.workerId,input);
    return reply({result});
  }catch(error){
    if(error instanceof RequestError)
      return reply({error:'Invalid request'},error.status);
    if(error instanceof Error&&
       (error.message==='Stale or unauthorized inspection lease'||
        error.message==='Inspection lease expired before completion'))
      return reply({error:'Inspection lease unavailable'},409);
    return reply({error:'Inspection completion unavailable'},503);
  }
}
