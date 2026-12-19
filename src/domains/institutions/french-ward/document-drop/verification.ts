import { createHash } from "node:crypto";
import { hasSignature, maxFileBytes } from "./contract";

// Leave time for the receipt transaction and platform shutdown before the 360s lease expires.
export const verificationDeadlineMs = 270_000;
export const verificationLeaseMarginMs = 90_000;
export class VerificationDeadline extends Error {
  constructor() { super("Verification deadline exceeded"); }
}
export class VerificationRejected extends Error {}

type VerificationFile = {storageKey:string;byteLength:number;mediaType:string};
type OpenResult = {
  statusCode:number;
  stream?:ReadableStream<Uint8Array>|null;
  blob?:{size?:number|null;contentType?:string|null;etag?:string|null}|null;
};
export type OpenVerificationBlob = (key:string,options:{
  access:"private";useCache:false;abortSignal:AbortSignal;
})=>Promise<OpenResult|null>;

// A stuck transport or reader cannot keep the verification task waiting after abort.
// Observe both promise outcomes even when abort wins; remove listeners per operation.
function waitFor<T>(work:Promise<T>,signal:AbortSignal):Promise<T> {
  return new Promise<T>((resolve,reject)=>{
    const cleanup=()=>signal.removeEventListener("abort",abort);
    const abort=()=>{cleanup();reject(signal.reason);};
    work.then(value=>{cleanup();resolve(value);},error=>{cleanup();reject(error);});
    if(signal.aborted)abort();
    else signal.addEventListener("abort",abort,{once:true});
  });
}
// The slot outlives the metadata deadline, and neither successful nor failed
// probes reset its durable grant-wide cooldown.
export const metadataProbeDeadlineMs=3_000;
export const metadataProbeSlotMs=5_000;
export const maxMetadataProbes=1_000;
export async function probeDropBlob(key:string,deadlineAt:number,lookup:(key:string,signal:AbortSignal)=>Promise<boolean>) {
  const controller=new AbortController(),signal=controller.signal;
  const expire=()=>controller.abort(new VerificationDeadline());
  const timer=setTimeout(expire,Math.max(0,deadlineAt-Date.now()));
  const check=()=>{if(Date.now()>=deadlineAt&&!signal.aborted)expire();signal.throwIfAborted();};
  try {
    check();
    const present=await waitFor(lookup(key,signal),signal);
    check();
    return present;
  }finally{clearTimeout(timer);controller.abort();}
}

function cancelStream(stream:ReadableStream<Uint8Array>) {
  void stream.cancel().catch(()=>{});
}

export async function verifyDropBlob(file:VerificationFile,deadlineAt:number,openBlob:OpenVerificationBlob) {
  const controller=new AbortController(),signal=controller.signal;
  const expire=()=>controller.abort(new VerificationDeadline());
  const check=()=>{
    if(Date.now()>=deadlineAt&&!signal.aborted)expire();
    signal.throwIfAborted();
  };
  let stream:ReadableStream<Uint8Array>|undefined;
  let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  const timer=setTimeout(expire,Math.max(0,deadlineAt-Date.now()));
  try {
    check();
    const opening=openBlob(file.storageKey,{access:"private",useCache:false,abortSignal:signal}).then(result=>{
      // A provider response arriving after abort is never adopted or read.
      if(signal.aborted){
        if(result?.stream)cancelStream(result.stream);
        throw signal.reason;
      }
      return result;
    });
    const result=await waitFor(opening,signal);
    stream=result?.stream??undefined;
    check();
    if(!result||result.statusCode!==200||!stream||!result.blob)throw Error("Upload not received");
    const blob=result.blob;
    if(blob.size!==file.byteLength||blob.contentType!==file.mediaType||file.byteLength>maxFileBytes)
      throw new VerificationRejected("File metadata mismatch");
    if(typeof blob.etag!=="string"||!blob.etag)throw Error("Missing object identity");
    const etag=blob.etag,digest=createHash("sha256");
    reader=stream.getReader();
    let size=0,checked=false;const prefix=new Uint8Array(16);
    for(;;){
      check();
      const {done,value}=await waitFor(reader.read(),signal);
      check();
      if(done)break;
      if(size+value.byteLength>file.byteLength)throw new VerificationRejected("Size mismatch");
      if(size<16)prefix.set(value.subarray(0,16-size),size);
      size+=value.byteLength;
      if(!checked&&size>=Math.min(16,file.byteLength)){
        checked=true;
        if(!hasSignature(file.mediaType,prefix.subarray(0,Math.min(size,16))))
          throw new VerificationRejected("File format mismatch");
      }
      digest.update(value);
    }
    if(size!==file.byteLength)throw Error("Incomplete verification");
    if(!checked)throw new VerificationRejected("File format mismatch");
    check();
    return {sha256:digest.digest("hex"),etag};
  } finally {
    clearTimeout(timer);
    // Abort the actual SDK request as well as canceling the stream. Never wait on a
    // potentially stalled underlying cancel promise, including on early rejection.
    controller.abort();
    if(reader){
      void reader.cancel().catch(()=>{});
      reader.releaseLock();
    }else if(stream)cancelStream(stream);
  }
}
