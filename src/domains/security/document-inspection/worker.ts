import { createHash } from 'node:crypto';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateReceipt,type Receipt } from './contract';
import { assertOutcome,type Outcome,type ScannerEvidence } from './outcome';

export type Scan = (file:string,mediaType:string,signal:AbortSignal)=>Promise<{disposition:'SCAN_PASSED'|'THREAT_DETECTED'|'UNSCANNABLE';reason:string;scanner:ScannerEvidence}>;
export type Fetcher=typeof fetch;
export function checkSignedUrl(url:string,expectedHost:string,key:string):URL {
 const u=new URL(url);
 if(u.protocol!=='https:'||u.hostname!==expectedHost||u.port||u.username||u.password||u.hash||
    !expectedHost.endsWith('.private.blob.vercel-storage.com')||
    u.pathname!=='/'+key.split('/').map(encodeURIComponent).join('/')||u.searchParams.get('cache')!=='0')throw Error('Invalid object-specific transport');
 return u;
}
// Call from a private worker only; signer is on AXPT control plane. No bearer
// storage credential is accepted, redirected, persisted or logged here.
export async function inspectClaim(receipt:Receipt,url:string,expectedHost:string,expiresAt:Date,validUntil:number,scan:Scan,fetcher:Fetcher=fetch):Promise<Outcome>{
 validateReceipt(receipt);
 let dir:string|undefined;
 const time=Math.min(540_000,expiresAt.getTime()-Date.now()-15_000);
 if(!Number.isFinite(time)||time<=0)return {disposition:'SCAN_FAILED',reason:'LEASE_EXPIRED'};
 const stop=AbortSignal.timeout(time);
 try {
  const validated=checkSignedUrl(url,expectedHost,receipt.storageKey);
  const now=Date.now();
  if(!Number.isSafeInteger(validUntil)||
     validUntil<=now||
     validUntil>now+120_000||
     validUntil>expiresAt.getTime()-15_000)
    return {disposition:'SCAN_FAILED',reason:'INVALID_READ_EXPIRY'};
  dir=await mkdtemp(join(tmpdir(),'axpt-inspection-'));
  const file=join(dir,'payload');
  const response=await fetcher(validated,{method:'GET',redirect:'error',cache:'no-store',signal:stop,headers:{'Accept-Encoding':'identity'}});
  if(response.status!==200||!response.body||response.redirected){await response.body?.cancel();return {disposition:'SCAN_FAILED',reason:'OBJECT_READ_FAILED'};}
  const h=response.headers;
  if(h.get('content-encoding')&&h.get('content-encoding')!=='identity'){await response.body.cancel();return {disposition:'SCAN_FAILED',reason:'UNEXPECTED_TRANSPORT_ENCODING'};}
  if(!h.get('etag')||!h.get('content-length')||!h.get('content-type')){await response.body.cancel();return {disposition:'SCAN_FAILED',reason:'OBJECT_METADATA_UNAVAILABLE'};}
  if(h.get('etag')!==receipt.etag||h.get('content-length')!==String(receipt.byteLength)||h.get('content-type')!==receipt.mediaType){
   await response.body.cancel();return {disposition:'INTEGRITY_FAILED',reason:'OBJECT_METADATA_MISMATCH'};
  }
  const handle=await open(file,'wx',0o600);
  let size=0;const digest=createHash('sha256');
  const reader=response.body.getReader();
  try{
   for(;;){stop.throwIfAborted();const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;if(size>receipt.byteLength)return {disposition:'INTEGRITY_FAILED',reason:'OBJECT_LENGTH_MISMATCH'};
    digest.update(value);await handle.writeFile(value);
   }
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();await handle.close();}
  if(size!==receipt.byteLength)return {disposition:'SCAN_FAILED',reason:'INCOMPLETE_TRANSFER'};
  const sha256=digest.digest('hex');
  if(sha256!==receipt.sha256)return {disposition:'INTEGRITY_FAILED',reason:'OBJECT_DIGEST_MISMATCH'};
  stop.throwIfAborted();
  const result=await scan(file,receipt.mediaType,stop);
  const outcome:Outcome={...result,observed:{sha256,etag:receipt.etag,byteLength:size,mediaType:receipt.mediaType}};
  stop.throwIfAborted();assertOutcome(receipt,outcome);
  return outcome;
 }catch{return {disposition:'SCAN_FAILED',reason:'INSPECTION_OR_TRANSPORT_FAILED'};}
 finally{if(dir)await rm(dir,{recursive:true,force:true});}
}

// One bounded unit of work. Private transport supplies a committed lease; the
// client adapter authenticates the worker independently. No parallel loop.
export async function runInspectionOnce(client:{
 claim():Promise<null|{inspectionId:string;attempt:number;leaseId:string;workerId:string;receipt:Receipt;leaseExpiresAt:Date;presignedUrl:string;validUntil:number}>;
 complete(claim:{inspectionId:string;attempt:number;leaseId:string;workerId:string},outcome:Outcome):Promise<unknown>;
},host:string,scan:Scan,fetcher:Fetcher=fetch){
 const claim=await client.claim();if(!claim)return false;
 const outcome=await inspectClaim(claim.receipt,claim.presignedUrl,host,claim.leaseExpiresAt,claim.validUntil,scan,fetcher);
 await client.complete({inspectionId:claim.inspectionId,attempt:claim.attempt,leaseId:claim.leaseId,workerId:claim.workerId},outcome);
 return true;
}
