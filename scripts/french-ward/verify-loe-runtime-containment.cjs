const test = require('node:test'); const assert = require('node:assert/strict'); const path = require('node:path');
const dir = path.resolve(process.env.LOE_COMPILED_DIR || 'compiled');
const get = n => require(path.join(dir,n+'.js'));
const boundary = get('loeRuntimeBoundary');
test('runtime disabled even with env override',()=>{process.env.LOE_RUNTIME_ENABLED='true';assert.equal(boundary.isLoeRuntimeEnabled(),false);assert.throws(()=>boundary.assertLoeRuntimeEnabled(),/LOE_RUNTIME_NOT_AUTHORIZED/);delete process.env.LOE_RUNTIME_ENABLED;});
for (const name of ['resolveLoeActorAuthorityWithClient','nominateLoeRecipientWithClient','reviewAndIssueLoeInvitationWithClient','resolveLoeRecipientEntranceWithClient','submitLoeExpressionWithClient']) test(name+' denies before reading params',async()=>{const poison=new Proxy({}, {get(){throw Error('unexpected access')}});await assert.rejects(get(name)[name](poison),/LOE_RUNTIME_NOT_AUTHORIZED/);});
for (const name of ['loadKomaasLoeMattersWithClient','loadFrenchWardLoeWorkspaceWithClient']) test(name+' returns unavailable before reading params',async()=>{const poison=new Proxy({}, {get(){throw Error('unexpected access')}});assert.equal(await get(name)[name](poison),null);});
// Offline actual transport handler execution, not a mounted Next.js request.
const fs=require('node:fs');const vm=require('node:vm');
const ts=require(process.env.LOE_TYPESCRIPT_MODULE || 'typescript');
const source=path.resolve(process.env.LOE_SOURCE_ROOT || 'source');
for(const route of ['app/api/chambers/komaas/loe/nominate/route.ts','app/api/french-ward/home/actions/review-loe/route.ts','app/api/french-ward/loe/[reference]/submit/route.ts']) test(route+' rejects direct invocation',async()=>{
  const input=fs.readFileSync(path.join(source,route),'utf8');
  const js=ts.transpileModule(input,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.equal(js.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const exports={};vm.runInNewContext(js.outputText,{exports,Response,require:id=>{assert.equal(id,'@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary');return boundary;}});
  const response=await exports.POST(new Proxy({}, {get(){throw Error('request read')}}));
  assert.equal(response.status,503);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal((await response.json()).error,'LOE_RUNTIME_NOT_AUTHORIZED');
});

test('LOE row lock plan deduplicates and orders by table then exact ID',()=>{
 const targets=[{table:'InstitutionalAccessGrant',id:'g'},{table:'User',id:'b'},{table:'Session',id:'s'},{table:'User',id:'a'},{table:'User',id:'b'}];
 assert.deepEqual(boundary.planLoeRowLocks(targets),[targets[3],targets[1],targets[2],targets[0]]);
});
test('LOE row lock plan rejects arbitrary identifiers',()=>assert.throws(()=>boundary.planLoeRowLocks([{table:'User; DROP TABLE',id:'u'}]),/LOE_LOCK_TARGET_INVALID/));
test('LOE row lock plan rejects empty targets',()=>assert.throws(()=>boundary.planLoeRowLocks([]),/LOE_LOCK_TARGETS_REQUIRED/));
test('LOE row lock plan rejects malformed IDs',()=>assert.throws(()=>boundary.planLoeRowLocks([{table:'User',id:' u'}]),/LOE_LOCK_TARGET_INVALID/));
test('LOE transaction owner denies before accessing client or callback',async()=>{const poison=new Proxy({}, {get(){throw Error('unexpected access')}});await assert.rejects(boundary.runLoeOwnedTransaction(poison,()=>{throw Error('unexpected callback')}),/LOE_RUNTIME_NOT_AUTHORIZED/);});
test('LOE row lock writer denies before reading transaction or targets',async()=>{const poison=new Proxy({}, {get(){throw Error('unexpected access')}});await assert.rejects(boundary.acquireLoeRowLocksInTransaction(poison,poison),/LOE_RUNTIME_NOT_AUTHORIZED/);});
