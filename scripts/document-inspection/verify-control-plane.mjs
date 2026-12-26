import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
 resolve(specifier,context,next){
  try{return next(specifier,context)}
  catch(error){
   if(error.code==='ERR_MODULE_NOT_FOUND'&&
      specifier.startsWith('.')&&!specifier.endsWith('.ts'))
    return next(specifier+'.ts',context);
   throw error;
  }
 }
});

const {
 handleClaim,handleCompletion
}=await import(
 '../../src/domains/security/document-inspection/control-plane.ts'
);

const secret=randomBytes(32).toString('hex');
const bearer='Bearer '+secret;
const workerId='axpt-document-inspector-01';

process.env.AXPT_DOCUMENT_INSPECTION_ENABLED='true';
process.env.AXPT_DOCUMENT_INSPECTION_SECRET=secret;

const completion={
 inspectionId:randomUUID(),
 attempt:1,
 leaseId:randomUUID(),
 outcome:{
  disposition:'SCAN_FAILED',
  reason:'OBJECT_READ_FAILED'
 }
};

function request(body,authorization=bearer,extra={}){
 const headers={
  'content-type':'application/json',
  ...extra
 };
 if(authorization!==null)
  headers.authorization=authorization;
 return new Request('https://fixture.invalid/inspection',{
  method:'POST',headers,body
 });
}

const forbidden=async()=>{
 assert.fail('Unauthorized execution callback invoked');
};

async function deny(handler,req,status){
 let calls=0;
 const response=await handler(req,async()=>{
  calls++;
  return null;
 });
 assert.equal(response.status,status);
 assert.equal(calls,0);
 assert.match(response.headers.get('cache-control'),/no-store/);
}

for(const [name,handler,body] of [
 ['claim',handleClaim,'{}'],
 ['completion',handleCompletion,JSON.stringify(completion)]
]){
 test(name+' denies missing credential',async()=>{
  await deny(handler,request(body,null),401);
 });

 test(name+' denies incorrect credential',async()=>{
  await deny(handler,request(body,'Bearer '+randomBytes(32).toString('hex')),401);
 });

 test(name+' denies disabled configuration',async()=>{
  process.env.AXPT_DOCUMENT_INSPECTION_ENABLED='false';
  try{await deny(handler,request(body),401)}
  finally{process.env.AXPT_DOCUMENT_INSPECTION_ENABLED='true'}
 });

 test(name+' authenticates before parsing malformed JSON',async()=>{
  await deny(handler,request('{',null),401);
 });

 test(name+' rejects unsupported content type',async()=>{
  await deny(handler,request(body,bearer,{
   'content-type':'text/plain'
  }),415);
 });

 test(name+' rejects oversized declared length',async()=>{
  await deny(handler,request(body,bearer,{
   'content-length':'8193'
  }),413);
 });

 test(name+' rejects oversized streamed body',async()=>{
  await deny(handler,request(' '.repeat(8193)),413);
 });

 test(name+' rejects inconsistent content length',async()=>{
  await deny(handler,request(body,bearer,{
   'content-length':String(Buffer.byteLength(body)+1)
  }),400);
 });

 test(name+' rejects malformed JSON',async()=>{
  await deny(handler,request('{'),400);
 });
}

test('claim derives fixed authenticated worker identity',async()=>{
 let calls=0;
 const response=await handleClaim(request('{}'),async id=>{
  calls++;
  assert.equal(id,workerId);
  return null;
 });
 assert.equal(response.status,200);
 assert.equal(calls,1);
 assert.deepEqual(await response.json(),{claim:null});
 assert.match(response.headers.get('cache-control'),/no-store/);
});

test('claim rejects caller-supplied worker identity',async()=>{
 await deny(handleClaim,request(JSON.stringify({
  workerId:'other'
 })),400);
});

test('claim rejects caller-selected document',async()=>{
 await deny(handleClaim,request(JSON.stringify({
  receiptId:randomUUID()
 })),400);
});

test('claim returns explicit expiry without caching',async()=>{
 const claim={
  inspectionId:randomUUID(),
  leaseId:randomUUID(),
  workerId,
  presignedUrl:'https://fixture.invalid/opaque',
  validUntil:Date.now()+120000
 };
 const response=await handleClaim(request('{}'),async()=>claim);
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{claim});
 assert.match(response.headers.get('cache-control'),/no-store/);
 assert.equal(response.headers.get('referrer-policy'),'no-referrer');
});

test('claim failure does not disclose internal exception',async()=>{
 const response=await handleClaim(request('{}'),async()=>{
  throw Error('PRIVATE_INTERNAL_DIAGNOSTIC');
 });
 assert.equal(response.status,503);
 assert.deepEqual(await response.json(),{
  error:'Inspection unavailable'
 });
});

test('completion derives worker identity and preserves bounded input',async()=>{
 let calls=0;
 const response=await handleCompletion(
  request(JSON.stringify(completion)),
  async(id,input)=>{
   calls++;
   assert.equal(id,workerId);
   assert.deepEqual(input,completion);
   return {eventId:'fixture-event',disposition:'SCAN_FAILED'};
  }
 );
 assert.equal(calls,1);
 assert.equal(response.status,200);
 assert.equal((await response.json()).result.eventId,'fixture-event');
});

for(const [name,change] of [
 ['worker identity injection',{workerId:'other'}],
 ['signed URL injection',{presignedUrl:'https://fixture.invalid'}],
 ['invalid inspection identity',{inspectionId:'bad'}],
 ['invalid lease identity',{leaseId:'bad'}],
 ['zero attempt',{attempt:0}],
 ['excessive attempt',{attempt:4}],
 ['string attempt',{attempt:'1'}],
 ['pending disposition',{outcome:{
  disposition:'PENDING_SCAN',reason:'INVALID'
 }}],
 ['invalid reason',{outcome:{
  disposition:'SCAN_FAILED',reason:'arbitrary text'
 }}],
 ['failure with scanner evidence',{outcome:{
  ...completion.outcome,scanner:{}
 }}],
 ['pass without evidence',{outcome:{
  disposition:'SCAN_PASSED',reason:'COMPLETE_SCAN'
 }}]
]){
 test('completion denies '+name,async()=>{
  await deny(handleCompletion,request(JSON.stringify({
   ...completion,...change
  })),400);
 });
}

const digest='a'.repeat(64);

const passed={
 ...completion,
 outcome:{
  disposition:'SCAN_PASSED',
  reason:'COMPLETE_SCAN',
  observed:{
   sha256:digest,
   etag:'fixture-etag',
   byteLength:128,
   mediaType:'image/png'
  },
  scanner:{
   engine:'ClamAV 1.5.5',
   definitions:{main:digest,daily:digest,bytecode:digest},
   definitionVersions:{main:63,daily:28217,bytecode:339},
   dailyBuiltAt:new Date().toISOString(),
   signatureVerified:true,
   policy:'SEC-DOC-01B/1'
  }
 }
};

test('completion accepts structurally complete scanner evidence',async()=>{
 const response=await handleCompletion(
  request(JSON.stringify(passed)),
  async(id,input)=>{
   assert.equal(id,workerId);
   assert.deepEqual(input,passed);
   return {disposition:'SCAN_PASSED'};
  }
 );
 assert.equal(response.status,200);
});

for(const [name,modify] of [
 ['extra scanner field',v=>v.outcome.scanner.rawLog='private'],
 ['unauthenticated signature',v=>v.outcome.scanner.signatureVerified=false],
 ['malformed definition digest',v=>v.outcome.scanner.definitions.daily='bad'],
 ['invalid definition version',v=>v.outcome.scanner.definitionVersions.daily=0],
 ['excessive object length',v=>v.outcome.observed.byteLength=262144001],
 ['invalid object digest',v=>v.outcome.observed.sha256='bad']
]){
 test('completion denies '+name,async()=>{
  const v=structuredClone(passed);
  modify(v);
  await deny(handleCompletion,request(JSON.stringify(v)),400);
 });
}

for(const message of [
 'Stale or unauthorized inspection lease',
 'Inspection lease expired before completion'
]){
 test('completion maps fenced rejection to conflict: '+message,async()=>{
  const response=await handleCompletion(
   request(JSON.stringify(completion)),
   async()=>{throw Error(message)}
  );
  assert.equal(response.status,409);
  assert.deepEqual(await response.json(),{
   error:'Inspection lease unavailable'
  });
 });
}

test('completion conceals internal database exception',async()=>{
 const response=await handleCompletion(
  request(JSON.stringify(completion)),
  async()=>{throw Error('PRIVATE_DATABASE_DIAGNOSTIC')}
 );
 assert.equal(response.status,503);
 assert.deepEqual(await response.json(),{
  error:'Inspection completion unavailable'
 });
});

test('unauthenticated completion never invokes callback',async()=>{
 const response=await handleCompletion(
  request(JSON.stringify(passed),null),forbidden
 );
 assert.equal(response.status,401);
});

test('stalled body is rejected before execution',async()=>{
 const stream=new ReadableStream({
  start(controller){
   controller.enqueue(new TextEncoder().encode('{'));
  }
 });
 const req=new Request('https://fixture.invalid/inspection',{
  method:'POST',
  headers:{
   authorization:bearer,
   'content-type':'application/json'
  },
  body:stream,
  duplex:'half'
 });
 await deny(handleClaim,req,408);
});
