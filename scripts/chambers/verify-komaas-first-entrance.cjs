'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'../..');
const load=(file,dependencies)=>{
 const content=fs.readFileSync(path.join(root,file),'utf8');
 const js=ts.transpileModule(content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mod={exports:{}};
 new Function('module','exports','require',js)(mod,mod.exports,name=>{
   if(name in dependencies)return dependencies[name];
   throw new Error('UNEXPECTED_TEST_IMPORT '+name);
 });
 return mod.exports;
};
const eligibility = load('src/domains/institutional-access/resolveInstitutionalVisitorSignInWithClient.ts',{
 '../auth/resolveInstitutionalSignInEligibility':{resolveInstitutionalSignInEligibility:args=>args.permissions?.includes('PREEXISTING')?{eligible:true,audience:'ADMIN'}:{eligible:false,audience:null}},
 './resolveInstitutionalAccessWithClient':{resolveInstitutionalAccessWithClient:async()=>({allowed:false})},
 '../institutions/french-ward/commercial/loe/loeRuntimeBoundary':{isLoeRuntimeEnabled:()=>false},
 '../institutions/french-ward/commercial/loe/resolveLoeRecipientEntranceWithClient':{mapLoeVisitorEligibilityQuery:()=>({})},
 '../instruments/access/resolveIndividualDelegationAcceptanceWithClient':{resolveIndividualDelegationAcceptanceWithClient:async p=>({allowed:p.delegatedAuthorityId==='delegation-1' && p.recipientUserId==='komana',reason:'TEST'})},
 '../instruments/access/komaasFoundationalParticipation':{resolveKomaasFoundationalParticipation:async()=>({stage:'DENIED'})},
 '../instruments/access/individualDelegationAcceptanceContract':{INDIVIDUAL_DELEGATION_ACCEPTANCE_V1:{authorityKey:'KOMAAS_CHAMBER_ENTRY_V1'}}
}).resolveInstitutionalVisitorSignInWithClient;
const absent={institutionalAccessGrant:{findMany:async()=>[]}};
const valid={...absent,instrumentAuthority:{findMany:async()=>[{id:'delegation-1'}]},instrumentDelegationAcceptance:{findUnique:async()=>null}};
let principal={userId:'administrator',sessionId:'session-1',permissions:['SYSTEM_MANAGE_AUTH']};
let session={userId:'administrator',persistedSessionId:'session-1'};
const identity=load('src/domains/instruments/commands/ensureKomaasParticipantIdentity.ts',{
 'node:crypto':require('node:crypto'),
 'bcryptjs':{hash:async()=> 'mock-disabled-password-hash'},
 '@/domains/auth/getPrincipal':{getPrincipal:async()=>principal},
 '@/domains/auth/permissions':{PERMISSIONS:{SYSTEM_MANAGE_AUTH:'SYSTEM_MANAGE_AUTH'}},
 '@/lib/auth/session':{getSessionFromCookie:async()=>session}
}).ensureKomaasParticipantIdentity;
function mockDb(){
 const users=new Map(),events=[];
 const tx={session:{findFirst:async()=>({id:'session-1'})},$queryRaw:async()=>[],user:{
  findMany:async({where})=>[...users.values()].filter(u=>u.email.toLowerCase()===where.email.equals).slice(0,2),
  findUnique:async({where})=>where.username?[...users.values()].find(u=>u.username===where.username)||null:null,
  create:async({data})=>{const u={...data,id:'komana'};users.set(u.id,u);return u;}
 },domainEvent:{create:async({data})=>{events.push(data);return {id:'event-1'};}}};
 return {users,events,client:{$transaction:async(fn)=>{const before=new Map(users),oldEvents=events.length;try{return await fn(tx)}catch(e){users.clear();for(const [k,v] of before)users.set(k,v);events.length=oldEvents;throw e;}}}};
}
async function main(){
 assert.equal((await eligibility({client:absent,userId:'komana',email:'komaasgroup@gmail.com'})).eligible,false);
 console.log('PASS_NO_DELEGATION_NO_PIN_ELIGIBILITY');
 assert.deepEqual(await eligibility({client:valid,userId:'komana',email:'komaasgroup@gmail.com'}),{eligible:true,audience:'INSTITUTIONAL_VISITOR'});
 console.log('PASS_REGISTERED_DELEGATION_NO_ACK_PIN_ELIGIBILITY');
 const wrong={...valid,instrumentAuthority:{findMany:async()=>[{id:'other'}]}};
 assert.equal((await eligibility({client:wrong,userId:'komana',email:'komaasgroup@gmail.com'})).eligible,false);
 const duplicate={...valid,instrumentAuthority:{findMany:async()=>[{id:'delegation-1'},{id:'delegation-2'}]}};
 assert.equal((await eligibility({client:duplicate,userId:'komana',email:'komaasgroup@gmail.com'})).eligible,false);
 console.log('PASS_MISMATCH_AND_DUPLICATE_DENIED');
 assert.equal((await eligibility({client:absent,userId:'other',email:'other@example.com',permissions:['PREEXISTING']})).audience,'ADMIN');
 console.log('PASS_UNRELATED_SIGNIN_ELIGIBILITY_PRESERVED');
 process.env.KOMAAS_FOUNDATIONAL_IDENTITY_ENABLED='true';
 const db=mockDb();const first=await identity(db.client);assert.equal(first.created,true);assert.equal(first.userId,'komana');
 assert.equal(db.users.get('komana').isAdmin,false);assert.equal(db.events.length,1);
 const retry=await identity(db.client);assert.equal(retry.created,false);assert.equal(db.events.length,1);assert.equal(db.users.size,1);
 console.log('PASS_NONADMIN_IDENTITY_AND_REPLAY_NO_GRANTS');
 principal={...principal,permissions:[]};await assert.rejects(identity(db.client),/UNAUTHORIZED/);principal={...principal,permissions:['SYSTEM_MANAGE_AUTH']};
 process.env.KOMAAS_FOUNDATIONAL_IDENTITY_ENABLED='false';await assert.rejects(identity(db.client),/DISABLED/);
 console.log('PASS_ADMIN_AND_FEATURE_GATES');
}
main().catch(e=>{console.error(e);process.exitCode=1});
