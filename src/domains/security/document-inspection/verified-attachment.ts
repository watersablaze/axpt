import {createHash} from 'node:crypto';
import {mkdtemp,open,unlink,rmdir,rm,type FileHandle} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateReceipt,type Receipt} from './contract';

type PrivateRead=(key:string,options:{access:'private';useCache:false;abortSignal:AbortSignal})=>Promise<{
 statusCode:number;stream?:ReadableStream<Uint8Array>|null;
 blob?:{size?:number|null;contentType?:string|null;etag?:string|null}|null
}|null>;

// One temporary attachment per function instance; never reserve more than 250 MiB.
let occupied=false;
const reject=()=>Error('Verified attachment unavailable');
const MAX_DURATION=270_000;
const CHUNK=256*1024;
function wait<T>(work:Promise<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  const done=()=>signal.removeEventListener('abort',abort);
  const abort=()=>{done();reject(signal.reason);};
  work.then(v=>{done();resolve(v);},e=>{done();reject(e);});
  if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
 });
}
const cancel=(s:ReadableStream<Uint8Array>)=>{void s.cancel().catch(()=>{});};

// No response body is exposed until the complete snapshot and final authority agree.
// The pathname is removed before provider access; the same private FD is used for delivery.
export async function verifiedAttachment(receipt:Receipt,read:PrivateRead,authorize:()=>Promise<boolean>,
 requestSignal:AbortSignal,timeoutMs=MAX_DURATION):Promise<ReadableStream<Uint8Array>>{
 validateReceipt(receipt);
 if(occupied||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>MAX_DURATION)throw reject();
 requestSignal.throwIfAborted();
 occupied=true;
 const controller=new AbortController(),signal=controller.signal;
 const abort=()=>controller.abort(reject());
 requestSignal.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,timeoutMs);
 let dir:string|undefined,fd:FileHandle|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 let providerStream:ReadableStream<Uint8Array>|undefined;
 let closing:Promise<void>|undefined,handedOff=false;
 const cleanup=()=>{
  if(closing)return closing;
  clearTimeout(timer);requestSignal.removeEventListener('abort',abort);
  closing=(async()=>{
   try{
    if(reader){void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{}}
    else if(providerStream)cancel(providerStream);
    if(fd)await fd.close();
   }finally{
    try{if(dir)await rm(dir,{recursive:true,force:true});}finally{occupied=false;}
   }
  })();
  return closing;
 };
 try{
  if(requestSignal.aborted)abort();
  signal.throwIfAborted();
  dir=await mkdtemp(join(tmpdir(),'axpt-retrieval-'));
  const path=join(dir,'artifact');
  fd=await open(path,'wx+',0o600);
  await unlink(path);await rmdir(dir);dir=undefined;
  signal.throwIfAborted();
  const pending=read(receipt.storageKey,{access:'private',useCache:false,abortSignal:signal}).then(result=>{
   if(signal.aborted){if(result?.stream)cancel(result.stream);throw signal.reason;}
   return result;
  });
  const result=await wait(pending,signal);
  providerStream=result?.stream??undefined;
  signal.throwIfAborted();
  if(!result||result.statusCode!==200||!providerStream||!result.blob||
     result.blob.size!==receipt.byteLength||result.blob.contentType!==receipt.mediaType||
     result.blob.etag!==receipt.etag)throw reject();
  reader=providerStream.getReader();
  const hash=createHash('sha256');let size=0;
  for(;;){
   const {done,value}=await wait(reader.read(),signal);signal.throwIfAborted();
   if(done)break;
   if(!(value instanceof Uint8Array)||size+value.byteLength>receipt.byteLength)throw reject();
   // Own the bytes while asynchronous filesystem writes are in progress.
   for(let at=0;at<value.byteLength;){
    signal.throwIfAborted();
    const bytes=Buffer.from(value.subarray(at,at+CHUNK));
    for(let written=0;written<bytes.length;){
     signal.throwIfAborted();
     const {bytesWritten}=await fd.write(bytes,written,bytes.length-written,size+at+written);
     if(bytesWritten<1)throw reject();written+=bytesWritten;
    }
    hash.update(bytes);at+=bytes.length;
   }
   size+=value.byteLength;
  }
  if(size!==receipt.byteLength||hash.digest('hex')!==receipt.sha256||
     (await fd.stat()).size!==size)throw reject();
  reader.releaseLock();reader=undefined;providerStream=undefined;
  signal.throwIfAborted();
  if(await wait(authorize(),signal)!==true)throw reject();
  signal.throwIfAborted();
  const artifact=fd;let offset=0;
  let outputController:ReadableStreamDefaultController<Uint8Array>|undefined;
  const finish=async()=>{signal.removeEventListener('abort',onAbort);await cleanup();};
  const onAbort=()=>{try{outputController?.error(reject());}catch{}void finish().catch(()=>{});};
  const stream=new ReadableStream<Uint8Array>({
   start(c){outputController=c;signal.addEventListener('abort',onAbort,{once:true});},
   async pull(c){
    try{
     signal.throwIfAborted();
     const b=Buffer.alloc(Math.min(CHUNK,size-offset));
     const {bytesRead}=await artifact.read(b,0,b.length,offset);
     signal.throwIfAborted();
     if(bytesRead<1)throw reject();
     offset+=bytesRead;
     if(offset===size){await finish();requestSignal.throwIfAborted();c.enqueue(b.subarray(0,bytesRead));c.close();}
     else c.enqueue(b.subarray(0,bytesRead));
    }catch{try{c.error(reject());}catch{}await finish();}
   },
   async cancel(){abort();await finish();}
  },{highWaterMark:0});
  handedOff=true;
  return stream;
 }finally{
  if(!handedOff){abort();await cleanup();}
 }
}
