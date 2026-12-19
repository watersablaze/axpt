import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verifyDropBlob, VerificationDeadline, VerificationRejected, type OpenVerificationBlob } from "../../src/domains/institutions/french-ward/document-drop/verification";

const bytes=Buffer.from("%PDF-1.7\n% synthetic verification fixture\n%%EOF\n");
const file={storageKey:"qa/synthetic",byteLength:bytes.length,mediaType:"application/pdf"};
const metadata={size:bytes.length,contentType:"application/pdf",etag:"qa-etag"};
const response=(stream:ReadableStream<Uint8Array>)=>({statusCode:200,blob:metadata,stream});
const source=(chunks:Uint8Array[])=>new ReadableStream<Uint8Array>({start(c){for(const x of chunks)c.enqueue(x);c.close();}});
const pass=(label:string)=>console.log("PASS",label);
async function main(){
  let seenSignal:AbortSignal|undefined;
  const open:OpenVerificationBlob=async(key,options)=>{
    assert.equal(key,file.storageKey);assert.equal(options.access,"private");assert.equal(options.useCache,false);
    seenSignal=options.abortSignal;
    return response(source([bytes.subarray(0,2),bytes.subarray(2,12),bytes.subarray(12)]));
  };
  const good=await verifyDropBlob(file,Date.now()+5000,open);
  assert.deepEqual(good,{sha256:createHash("sha256").update(bytes).digest("hex"),etag:metadata.etag});
  assert.equal(seenSignal?.aborted,true);
  pass("split-signature stream exact digest, ETag, private uncached read and signal");

  let canceled=false;
  await assert.rejects(verifyDropBlob(file,Date.now()+5000,async()=>({
    statusCode:200,blob:{...metadata,size:bytes.length+1},
    stream:new ReadableStream<Uint8Array>({cancel(){canceled=true;}})
  })),VerificationRejected);
  assert.ok(canceled);pass("metadata rejection cancels unread body");

  canceled=false;
  await assert.rejects(verifyDropBlob(file,Date.now()+5000,async()=>response(
    new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.alloc(16,0x41));},cancel(){canceled=true;}})
  )),VerificationRejected);
  assert.ok(canceled);pass("invalid signature rejects before stalled body completes");

  let bodyCanceled=false,bodySignal:AbortSignal|undefined;
  const started=Date.now();
  await assert.rejects(verifyDropBlob(file,Date.now()+60,async(_key,options)=>{
    bodySignal=options.abortSignal;
    return response(new ReadableStream<Uint8Array>({
      start(c){c.enqueue(bytes.subarray(0,16));},
      cancel(){bodyCanceled=true;return new Promise<void>(()=>{});}
    }));
  }),VerificationDeadline);
  assert.ok(bodySignal?.aborted);assert.ok(bodyCanceled);assert.ok(Date.now()-started<2000);
  pass("stalled body deadline aborts and cancels without waiting for stalled cancellation");

  let requestSignal:AbortSignal|undefined;
  const began=Date.now();
  await assert.rejects(verifyDropBlob(file,Date.now()+60,async(_key,options)=>{
    requestSignal=options.abortSignal;
    return new Promise<never>(()=>{});
  }),VerificationDeadline);
  assert.ok(requestSignal?.aborted);assert.ok(Date.now()-began<2000);
  pass("stalled object opening aborts and rejects within deadline");

  let late!: (r:ReturnType<typeof response>)=>void;
  let lateCanceled=false;
  await assert.rejects(verifyDropBlob(file,Date.now()+60,async()=>new Promise<ReturnType<typeof response>>(r=>{late=r;})),VerificationDeadline);
  late(response(new ReadableStream<Uint8Array>({cancel(){lateCanceled=true;}})));
  await new Promise<void>(r=>setTimeout(r,0));
  assert.ok(lateCanceled);pass("late object response canceled without adoption");

  let attempted=false;
  await assert.rejects(verifyDropBlob(file,Date.now()-1,async()=>{attempted=true;return null;}),VerificationDeadline);
  assert.equal(attempted,false);pass("expired deadline rejects before opening storage");

  await assert.rejects(verifyDropBlob(file,Date.now()+5000,async()=>response(source([bytes.subarray(0,16)]))),/Incomplete verification/);
  pass("incomplete body remains retryable, not terminal");
  console.log("FW_DROP_VERIFICATION_SMOKE_PASS 8");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
