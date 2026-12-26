import assert from 'node:assert/strict';
import { test } from 'node:test';

const {
 runInspectionLoop,
 waitForNextCycle,
 LOOP_INTERVALS
}=await import(
 '../../src/domains/security/document-inspection/worker-loop.ts'
);

async function exercise(sequence){
 const controller=new AbortController();
 const events=[];
 const delays=[];
 let calls=0;

 await runInspectionLoop({
  signal:controller.signal,

  execute:async()=>{
   const result=sequence[calls++];

   if(result instanceof Error)throw result;

   return result;
  },

  report:event=>events.push(event),

  wait:async ms=>{
   delays.push(ms);

   if(calls===sequence.length)
    controller.abort();
  }
 });

 return {calls,events,delays};
}

test('processed interval is bounded',async()=>{
 const r=await exercise(['PROCESSED']);
 assert.deepEqual(r.delays,[2000]);
 assert.equal(r.calls,1);
});

test('empty queue uses idle interval',async()=>{
 const r=await exercise(['IDLE']);
 assert.deepEqual(r.delays,[30000]);
});

test('failure backoff grows and caps',async()=>{
 const r=await exercise(
  Array.from({length:6},()=>Error('PRIVATE_FAILURE'))
 );

 assert.deepEqual(
  r.delays,
  [15000,30000,60000,120000,120000,120000]
 );
});

test('processed cycle resets failure backoff',async()=>{
 const r=await exercise([
  Error('failure'),
  Error('failure'),
  'PROCESSED',
  Error('failure')
 ]);

 assert.deepEqual(r.delays,[15000,30000,2000,15000]);
});

test('idle cycle resets failure backoff',async()=>{
 const r=await exercise([
  Error('failure'),
  Error('failure'),
  'IDLE',
  Error('failure')
 ]);

 assert.deepEqual(r.delays,[15000,30000,30000,15000]);
});

test('invalid cycle result is treated as failure',async()=>{
 const r=await exercise(['INVALID']);
 assert.deepEqual(r.delays,[15000]);
 assert.ok(r.events.includes('CYCLE_FAILED'));
});

test('diagnostics contain no raw exception details',async()=>{
 const r=await exercise([
  Error('PRIVATE_CREDENTIAL_AND_SIGNED_URL')
 ]);

 assert.deepEqual(r.events,[
  'WORKER_STARTED',
  'CYCLE_FAILED',
  'WORKER_STOPPED'
 ]);
});

test('already aborted worker never claims',async()=>{
 const controller=new AbortController();
 controller.abort();

 let calls=0;

 await runInspectionLoop({
  signal:controller.signal,
  execute:async()=>{
   calls++;
   return 'IDLE';
  }
 });

 assert.equal(calls,0);
});

test('shutdown drains active cycle without another claim',async()=>{
 const controller=new AbortController();

 let calls=0;
 let finished=false;
 let release;

 const active=new Promise(resolve=>{
  release=resolve;
 });

 const loop=runInspectionLoop({
  signal:controller.signal,

  execute:async()=>{
   calls++;
   await active;
   finished=true;
   return 'PROCESSED';
  },

  wait:async()=>assert.fail('Unexpected wait after shutdown')
 });

 controller.abort();

 assert.equal(calls,1);
 assert.equal(finished,false);

 release();
 await loop;

 assert.equal(finished,true);
 assert.equal(calls,1);
});

test('shutdown during idle wait prevents another claim',async()=>{
 const controller=new AbortController();
 let calls=0;

 await runInspectionLoop({
  signal:controller.signal,

  execute:async()=>{
   calls++;
   return 'IDLE';
  },

  wait:async(ms,signal)=>{
   assert.equal(ms,30000);
   assert.equal(signal,controller.signal);
   controller.abort();
  }
 });

 assert.equal(calls,1);
});

test('real wait releases promptly on abort',async()=>{
 const controller=new AbortController();

 const started=Date.now();
 const waiting=waitForNextCycle(30000,controller.signal);

 controller.abort();

 await waiting;

 assert.ok(Date.now()-started<1000);
});

test('already aborted wait returns immediately',async()=>{
 const controller=new AbortController();
 controller.abort();

 await waitForNextCycle(30000,controller.signal);
});

test('ordinary wait completes',async()=>{
 const controller=new AbortController();
 await waitForNextCycle(5,controller.signal);
});

test('execution remains strictly sequential',async()=>{
 const controller=new AbortController();

 let active=0;
 let peak=0;
 let calls=0;

 await runInspectionLoop({
  signal:controller.signal,

  execute:async()=>{
   active++;
   peak=Math.max(peak,active);

   await new Promise(resolve=>setTimeout(resolve,5));

   active--;
   calls++;

   if(calls===4)controller.abort();

   return 'PROCESSED';
  },

  wait:async()=>{}
 });

 assert.equal(calls,4);
 assert.equal(peak,1);
 assert.equal(active,0);
});

test('diagnostic callback failure does not interrupt execution',async()=>{
 const controller=new AbortController();
 let calls=0;

 await runInspectionLoop({
  signal:controller.signal,

  execute:async()=>{
   calls++;
   controller.abort();
   return 'PROCESSED';
  },

  report:()=>{throw Error('diagnostic failure')}
 });

 assert.equal(calls,1);
});

test('polling policy cannot be mutated',()=>{
 assert.ok(Object.isFrozen(LOOP_INTERVALS));
});
