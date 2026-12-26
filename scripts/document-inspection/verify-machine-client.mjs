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

const {createInspectionMachineClient}=await import(
 '../../src/domains/security/document-inspection/machine-client.ts'
);

const {handleClaim,handleCompletion}=await import(
 '../../src/domains/security/document-inspection/control-plane.ts'
);

const secret=randomBytes(32).toString('hex');
const config={
 controlOrigin:'https://control.fixture.invalid',
 secret
};

const workerId='axpt-document-inspector-01';

process.env.AXPT_DOCUMENT_INSPECTION_ENABLED='true';
process.env.AXPT_DOCUMENT_INSPECTION_SECRET=secret;

const claim={
 inspectionId:randomUUID(),
 attempt:1,
 leaseId:randomUUID(),
 workerId,
 leaseExpiresAt:new Date(Date.now()+600000),
 validUntil:Date.now()+120000,
 presignedUrl:'https://fixture.private.blob.vercel-storage.com/french-ward/drop/v1/g/r?cache=0&opaque=fixture',
 receipt:{
  sourceDomain:'FRENCH_WARD_DROP',
  receiptId:'r',
  origin:{
   kind:'RECIPIENT_GRANT',
   principalId:'p',
   grantId:'g'
  },
  storageKey:'french-ward/drop/v1/g/r',
  sha256:'a'.repeat(64),
  etag:'fixture-etag',
  byteLength:128,
  mediaType:'image/png',
  receivedAt:new Date()
 }
};

const outcome={
 disposition:'SCAN_FAILED',
 reason:'OBJECT_READ_FAILED'
};

const eventId=randomUUID();

function client(fetcher){
 return createInspectionMachineClient(config,fetcher);
}

function json(value){
 return Response.json(value);
}

function claimResponse(change){
 const value=structuredClone(claim);
 change(value);
 return json({claim:value});
}

test('authenticated claim and completion round trip',async()=>{
 let claims=0;
 let completions=0;

 const machine=client(async(url,options)=>{
  assert.equal(url.origin,config.controlOrigin);
  assert.equal(options.method,'POST');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.equal(options.headers.authorization,'Bearer '+secret);
  assert.ok(options.signal instanceof AbortSignal);

  const request=new Request(url,options);

  if(url.pathname.endsWith('/claim')){
   return handleClaim(request,async id=>{
    claims++;
    assert.equal(id,workerId);
    return claim;
   });
  }

  assert.equal(
   url.pathname,
   '/api/internal/document-inspection/complete'
  );

  const body=JSON.parse(options.body);

  assert.deepEqual(
   Object.keys(body).sort(),
   ['attempt','inspectionId','leaseId','outcome']
  );

  assert.ok(!options.body.includes(secret));
  assert.ok(!options.body.includes(claim.presignedUrl));
  assert.ok(!options.body.includes(workerId));

  return handleCompletion(request,async(id,input)=>{
   completions++;
   assert.equal(id,workerId);
   assert.deepEqual(input,{
    inspectionId:claim.inspectionId,
    attempt:claim.attempt,
    leaseId:claim.leaseId,
    outcome
   });
   return {eventId,disposition:outcome.disposition};
  });
 });

 const received=await machine.claim();

 assert.deepEqual(received,claim);
 assert.ok(received.leaseExpiresAt instanceof Date);
 assert.ok(received.receipt.receivedAt instanceof Date);

 assert.deepEqual(
  await machine.complete(received,outcome),
  {eventId,disposition:outcome.disposition}
 );

 assert.equal(claims,1);
 assert.equal(completions,1);
});

test('empty queue returns null',async()=>{
 const machine=client(async(url,options)=>
  handleClaim(new Request(url,options),async()=>null)
 );
 assert.equal(await machine.claim(),null);
});

test('administrative receipt survives serialization',async()=>{
 const machine=client(async()=>claimResponse(v=>{
  v.receipt.origin={
   kind:'ADMINISTRATIVE',
   principalId:'administrator'
  };
 }));

 const result=await machine.claim();

 assert.deepEqual(result.receipt.origin,{
  kind:'ADMINISTRATIVE',
  principalId:'administrator'
 });
});

for(const origin of [
 'http://control.fixture.invalid',
 'https://user:pass@control.fixture.invalid',
 'https://control.fixture.invalid/path',
 'https://control.fixture.invalid/?query=1',
 'https://control.fixture.invalid/#fragment',
 'https://control.fixture.invalid:8443'
]){
 test('rejects unsafe control origin '+origin,()=>{
  assert.throws(()=>createInspectionMachineClient({
   ...config,controlOrigin:origin
  }),/INVALID_CONTROL_ORIGIN/);
 });
}

for(const credential of [
 '',
 'invalid',
 'a'.repeat(64)
]){
 test('rejects malformed credential length '+credential.length,()=>{
  assert.throws(()=>createInspectionMachineClient({
   ...config,secret:credential
  }),/INVALID_MACHINE_CREDENTIAL/);
 });
}

for(const status of [301,401,403,409,429,500,503]){
 test('rejects control HTTP status '+status,async()=>{
  const machine=client(async()=>new Response(
   'PRIVATE_RESPONSE_DIAGNOSTIC',
   {status}
  ));
  await assert.rejects(
   machine.claim(),
   /^Error: CONTROL_TRANSPORT_FAILED$/
  );
 });
}

test('rejects redirected response',async()=>{
 const machine=client(async()=>{
  const response=json({claim});
  Object.defineProperty(response,'redirected',{value:true});
  return response;
 });
 await assert.rejects(machine.claim(),/CONTROL_TRANSPORT_FAILED/);
});

test('rejects non-JSON response',async()=>{
 const machine=client(async()=>new Response('not JSON'));
 await assert.rejects(machine.claim(),/CONTROL_TRANSPORT_FAILED/);
});

test('rejects malformed JSON response',async()=>{
 const machine=client(async()=>new Response('{',{
  headers:{'content-type':'application/json'}
 }));
 await assert.rejects(machine.claim(),/CONTROL_TRANSPORT_FAILED/);
});

test('rejects oversized declared response',async()=>{
 const machine=client(async()=>new Response('{}',{
  headers:{
   'content-type':'application/json',
   'content-length':'32769'
  }
 }));
 await assert.rejects(machine.claim(),/CONTROL_TRANSPORT_FAILED/);
});

test('rejects oversized streamed response',async()=>{
 const machine=client(async()=>new Response(
  ' '.repeat(32769),
  {headers:{'content-type':'application/json'}}
 ));
 await assert.rejects(machine.claim(),/CONTROL_TRANSPORT_FAILED/);
});

test('conceals transport exceptions',async()=>{
 const machine=client(async()=>{
  throw Error('PRIVATE_EXCEPTION '+secret+' '+claim.presignedUrl);
 });
 await assert.rejects(
  machine.claim(),
  /^Error: CONTROL_TRANSPORT_FAILED$/
 );
});

for(const [name,change] of [
 ['wrong worker',v=>v.workerId='other'],
 ['invalid inspection ID',v=>v.inspectionId='bad'],
 ['invalid lease ID',v=>v.leaseId='bad'],
 ['zero attempt',v=>v.attempt=0],
 ['excessive attempt',v=>v.attempt=4],
 ['string expiry',v=>v.validUntil='invalid'],
 ['fractional expiry',v=>v.validUntil=1.5],
 ['missing expiry',v=>delete v.validUntil],
 ['invalid lease timestamp',v=>v.leaseExpiresAt='invalid'],
 ['invalid receipt timestamp',v=>v.receipt.receivedAt='invalid'],
 ['invalid digest',v=>v.receipt.sha256='bad'],
 ['invalid object size',v=>v.receipt.byteLength=0],
 ['unknown source domain',v=>v.receipt.sourceDomain='other'],
 ['unknown origin',v=>v.receipt.origin.kind='other'],
 ['missing recipient grant',v=>delete v.receipt.origin.grantId],
 ['missing signed URL',v=>delete v.presignedUrl]
]){
 test('rejects malformed claim: '+name,async()=>{
  const machine=client(async()=>claimResponse(change));
  await assert.rejects(machine.claim());
 });
}

test('completion rejects foreign worker before HTTP',async()=>{
 let calls=0;
 const machine=client(async()=>{
  calls++;
  return json({});
 });
 await assert.rejects(
  machine.complete({...claim,workerId:'other'},outcome),
  /INVALID_WORKER_IDENTITY/
 );
 assert.equal(calls,0);
});

test('completion rejects contradictory disposition',async()=>{
 const machine=client(async()=>json({
  result:{eventId,disposition:'SCAN_PASSED'}
 }));
 await assert.rejects(
  machine.complete(claim,outcome),
  /INVALID_COMPLETION_ACKNOWLEDGEMENT/
 );
});

test('completion rejects malformed event identity',async()=>{
 const machine=client(async()=>json({
  result:{eventId:'bad',disposition:outcome.disposition}
 }));
 await assert.rejects(machine.complete(claim,outcome));
});

test('ambiguous completion is not automatically repeated',async()=>{
 let calls=0;
 const machine=client(async()=>{
  calls++;
  throw Error('SIMULATED_ACKNOWLEDGEMENT_LOSS');
 });
 await assert.rejects(
  machine.complete(claim,outcome),
  /CONTROL_TRANSPORT_FAILED/
 );
 assert.equal(calls,1);
});

test('disabled control plane denies machine client',async()=>{
 let executions=0;
 process.env.AXPT_DOCUMENT_INSPECTION_ENABLED='false';

 try{
  const machine=client(async(url,options)=>
   handleClaim(new Request(url,options),async()=>{
    executions++;
    return claim;
   })
  );

  await assert.rejects(machine.claim(),/CONTROL_TRANSPORT_FAILED/);
  assert.equal(executions,0);
 }finally{
  process.env.AXPT_DOCUMENT_INSPECTION_ENABLED='true';
 }
});
