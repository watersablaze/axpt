import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';

const {
  authenticateInspectionMachine:authenticate,
  INSPECTION_WORKER_ID
}=await import(
  '../../src/domains/security/document-inspection/machine-auth.ts'
);

const secret=randomBytes(32).toString('hex');
const config={enabled:'true',secret};
const bearer='Bearer '+secret;

test('valid dedicated credential',()=>{
  const identity=authenticate(bearer,config);
  assert.deepEqual(identity,{
    workerId:INSPECTION_WORKER_ID
  });
  assert.ok(Object.isFrozen(identity));
});

for(const [name,header,cfg] of [
  ['disabled',bearer,{...config,enabled:'false'}],
  ['missing activation',bearer,{secret}],
  ['missing configuration',bearer,{}],
  ['missing secret',bearer,{enabled:'true'}],
  ['malformed configured secret',bearer,{...config,secret:'short'}],
  ['repetitive configured secret','Bearer '+'a'.repeat(64),
    {...config,secret:'a'.repeat(64)}],
  ['missing authorization',null,config],
  ['empty authorization','',config],
  ['wrong scheme','Basic '+secret,config],
  ['wrong credential','Bearer '+randomBytes(32).toString('hex'),config],
  ['truncated credential',bearer.slice(0,-1),config],
  ['oversized credential',bearer+'0',config],
  ['multiple credentials',bearer+', '+bearer,config],
  ['trailing whitespace',bearer+' ',config],
  ['identity injection',bearer+' workerId=other',config],
  ['malformed credential','Bearer '+'z'.repeat(64),config]
]){
  test('denies '+name,()=>{
    assert.equal(authenticate(header,cfg),null);
  });
}

test('credential rotation invalidates predecessor',()=>{
  const rotated=randomBytes(32).toString('hex');
  const next={enabled:'true',secret:rotated};
  assert.equal(authenticate(bearer,next),null);
  assert.equal(
    authenticate('Bearer '+rotated,next)?.workerId,
    INSPECTION_WORKER_ID
  );
});
