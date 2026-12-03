'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const ts = require('typescript');
const root = path.resolve(__dirname,'../../');
const sha = s=>createHash('sha256').update(s,'utf8').digest('hex');
const session = {userId:'administrator',persistedSessionId:'session-1'};
const principal = {userId:'administrator',sessionId:'session-1',permissions:['SYSTEM_MANAGE_AUTH']};
const cache = new Map();
function load(file) {
  const full=path.resolve(root,file);
  if (cache.has(full)) return cache.get(full).exports;
  const m={exports:{}};cache.set(full,m);
  const source=fs.readFileSync(full,'utf8');
  const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const req=(name)=>{
    if(name==='node:crypto') return require('node:crypto');
    if(name==='node:util') return require('node:util');
    if(name==='@/domains/auth/getPrincipal')return {getPrincipal:async()=>principal};
    if(name==='@/domains/auth/permissions')return {PERMISSIONS:{SYSTEM_MANAGE_AUTH:'SYSTEM_MANAGE_AUTH'}};
    if(name==='@/lib/auth/session')return {getSessionFromCookie:async()=>session};
    if(name.startsWith('.'))return load(path.relative(root,path.resolve(path.dirname(full),name))+'.ts');
    throw new Error('Unexpected import: '+name);
  };
  new Function('require','module','exports',output)(req,m,m.exports);
  return m.exports;
}
const {establishKomaasFoundation}=load('src/domains/instruments/commands/establishKomaasFoundation.ts');
const {readFoundationalDelegationDecision}=load('src/domains/instruments/access/foundationalDelegationDecision.ts');
const {acceptIndividualDelegationWithClient}=load('src/domains/instruments/commands/acceptIndividualDelegationWithClient.ts');
const now = Date.now();
const iso=x=>new Date(x).toISOString();
const issuedAt=iso(now+120000),acceptedAt=iso(now+180000),effectiveAt=iso(now+240000);
const make=(id,key,holder,issuer,party,issuerRoot)=>({
  delegatedAuthorityId:id,instrumentId:'instrument-1',authorityKey:key,holderPartyId:party,
  issuerUserId:issuer,acceptorUserId:'bobby',evidenceId:'evidence-'+id,
  issuerAuthorityId:issuerRoot,acceptorAuthorityId:'root-bobby',recipientUserId:holder,
  issuedAt,acceptedAt,effectiveAt,expiresAt:null,
});
const decision={version:1,instrumentReference:'KG-FWI-PA-2026-001',registrarUserId:'administrator',grants:[
 make('grant-komana-entry','KOMAAS_CHAMBER_ENTRY_V1','komana','jamal','party-komana','root-jamal'),
 make('grant-jamal-entry','KOMAAS_CHAMBER_ENTRY_V1','jamal','komana','party-jamal','root-komana'),
 make('grant-komana-nomination','KOMAAS_LOE_NOMINATION_V1','komana','jamal','party-komana','root-jamal'),
]};
const decisionDocument=JSON.stringify(decision);
const agreementSha256=sha('independently-verified-test-agreement');
const approval={instrumentReference:'KG-FWI-PA-2026-001',decisionSha256:sha(decisionDocument),agreementSha256,
 issuerApprovals:[{userId:'jamal',signatureEvidenceSha256:sha('jamal-signature-test'),approvedAt:iso(now-60000)},
                  {userId:'komana',signatureEvidenceSha256:sha('komana-signature-test'),approvedAt:iso(now-60000)}],
 acceptorApproval:{userId:'bobby',signatureEvidenceSha256:sha('bobby-consent-test'),approvedAt:iso(now-60000)}};
const approvalsDocument=JSON.stringify(approval);
const input={decisionDocument,agreementSha256,approvalsDocument};
process.env.KOMAAS_FOUNDATIONAL_DECISION_SHA256=sha(decisionDocument);
process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256=agreementSha256;
process.env.KOMAAS_FOUNDATIONAL_APPROVALS_SHA256=sha(approvalsDocument);
process.env.KOMAAS_FOUNDATIONAL_ESTABLISHMENT_ENABLED='true';
process.env.KOMAAS_FOUNDATIONAL_REGISTRATION_ENABLED='true';
function newDB(){return {instruments:new Map(),parties:new Map(),authorities:new Map(),evidence:new Map(),events:[],acceptances:new Map()};}
function client(db, failAt) {
 const tx=(working)=>{
   const get=(name,id)=>working[name].get(id)||null;
   const create=(name,data)=>{
     if (name==='evidence' && data.id===failAt)throw new Error('INJECTED_EVIDENCE_FAILURE');
     if(working[name].has(data.id))throw new Error('DUPLICATE_ID');
     const row={createdAt:new Date(),...data};working[name].set(data.id,row);return row;
   };
   const instrument=(r)=>working.instruments.get(r)||null;
   const authority=(id,include)=>{const a=get('authorities',id);return !a?null:include?{...a,holderParty:get('parties',a.holderPartyId),instrument:[...working.instruments.values()].find(i=>i.id===a.instrumentId)}:a;};
   const rowAcceptance=(id)=>{const row=get('acceptances','acceptance-'+id);if(!row)return null;return {...row,
      instrument:[...working.instruments.values()].find(i=>i.id===row.instrumentId),
      delegatedAuthority:authority(row.delegatedAuthorityId,false),holder:get('parties',row.holderPartyId),
      issuerAuthority:authority(row.issuerAuthorityId,false),issuerParty:get('parties',row.issuerPartyId),
      acceptorAuthority:authority(row.acceptorAuthorityId,false),acceptorParty:get('parties',row.acceptorPartyId),
      evidence:get('evidence',row.evidenceId)};};
   return {
    session:{findFirst:async()=>({id:'session-1'})},
    institutionalInstrument:{findUnique:async({where})=>instrument(where.reference)},
    user:{findMany:async({where})=>where.id.in.map(id=>({id,name:id,displayName:id}))},
    instrumentParty:{findMany:async({where})=>[...working.parties.values()].filter(p=>p.instrumentId===where.instrumentId&&p.userId===where.userId),create:async({data})=>create('parties',{id:data.id||'party-'+data.userId,...data})},
    instrumentAuthority:{findMany:async({where})=>[...working.authorities.values()].filter(a=>a.instrumentId===where.instrumentId&&where.authorityKey?.in.includes(a.authorityKey)),findUnique:async({where,include})=>authority(where.id,include),create:async({data})=>create('authorities',{createdAt:new Date(),revokedAt:null,expiresAt:null,...data,conditions:data.conditions||null})},
    instrumentEvidence:{findUnique:async({where})=>get('evidence',where.id),create:async({data})=>create('evidence',{recordedAt:new Date(),...data})},
    instrumentDelegationAcceptance:{findUnique:async({where})=>rowAcceptance(where.delegatedAuthorityId),create:async({data})=>create('acceptances',{id:'acceptance-'+data.delegatedAuthorityId,...data,withdrawnAt:null,withdrawnByUserId:null,withdrawalAuthorityId:null,withdrawalPartyId:null,withdrawalEvidenceId:null,withdrawalEvidenceHash:null,withdrawalMode:null,withdrawalReason:null})},
    domainEvent:{create:async({data})=>{working.events.push(data);return {id:'event-'+working.events.length}}},
   };
 };
 const facade=tx(db);
 facade.institutionalInstrument.create=async({data})=>{const row={...data,createdAt:new Date()};db.instruments.set(data.reference,row);return row;};
 // Transaction uses isolated snapshot for atomicity and commits only on success.
 return {$transaction:async(fn)=>{
   const w=structuredClone(db),t=tx(w);
   t.institutionalInstrument.create=async({data})=>{if(w.instruments.has(data.reference))throw new Error('DUPLICATE_REFERENCE');const row={...data,createdAt:new Date()};w.instruments.set(data.reference,row);return row;};
   t.instrumentParty.create=async({data})=>{const id=data.id||'party-'+data.userId;return (()=>{if(w.parties.has(id))throw new Error('DUPLICATE_PARTY');const row={...data,id};w.parties.set(id,row);return row;})();};
   const result=await fn(t);
   for(const name of ['instruments','parties','authorities','evidence','acceptances']){db[name].clear();for(const [k,v] of w[name])db[name].set(k,v);}
   db.events.splice(0,db.events.length,...w.events);
   return result;
 }};
}
async function main(){
 const db=newDB();
 // Rollback even after creating instrument, parties, roots and delegated authority.
 await assert.rejects(establishKomaasFoundation(input,client(db,'evidence-grant-jamal-entry')),/INJECTED_EVIDENCE_FAILURE/);
 assert.equal(db.instruments.size,0);assert.equal(db.authorities.size,0);assert.equal(db.evidence.size,0);assert.equal(db.events.length,0);
 console.log('PASS_ATOMIC_ROLLBACK');
 const first=await establishKomaasFoundation(input,client(db));
 assert.equal(first.created,true);assert.equal(first.delegationIds.length,3);
 assert.equal(db.instruments.size,1);assert.equal(db.authorities.size,6);assert.equal(db.evidence.size,5);
 for(const g of decision.grants){
   const evidence=db.evidence.get(g.evidenceId);
   assert.equal(readFoundationalDelegationDecision(evidence,g.delegatedAuthorityId)?.grant.delegatedAuthorityId,g.delegatedAuthorityId);
 }
 console.log('PASS_THREE_PROTECTED_ISSUANCES_AND_DOCUMENTARY_FINGERPRINTS');
 const eventCount=db.events.length;
 const second=await establishKomaasFoundation(input,client(db));
 assert.equal(second.created,false);assert.deepEqual(second.delegationIds,first.delegationIds);
 assert.equal(db.authorities.size,6);assert.equal(db.evidence.size,5);assert.equal(db.events.length,eventCount);
 console.log('PASS_IDEMPOTENT_REPLAY_NO_DUPLICATES');
 // PostgreSQL JSONB does not preserve object key order. Reordered but
 // structurally identical conditions must remain a valid retry.
 const stored=db.authorities.get('grant-komana-entry');
 const reorderedConditions=Object.fromEntries(Object.entries(stored.conditions).reverse());
 db.authorities.set('grant-komana-entry',{...stored,conditions:reorderedConditions});
 const reordered=await establishKomaasFoundation(input,client(db));
 assert.equal(reordered.created,false);
 assert.deepEqual(reordered.delegationIds,first.delegationIds);
 assert.equal(db.authorities.size,6);
 assert.equal(db.evidence.size,5);
 assert.equal(db.events.length,eventCount);
 console.log('PASS_JSONB_REORDERED_CONDITIONS_REPLAY');
 // A real authorization change must still fail the same retry gate.
 db.authorities.set('grant-komana-entry',{
   ...stored,conditions:{...reorderedConditions,capability:'ADMINISTER'}
 });
 await assert.rejects(
   establishKomaasFoundation(input,client(db)),
   /KOMAAS_ESTABLISHMENT_DELEGATION_RETRY_CONFLICT/
 );
 assert.equal(db.authorities.size,6);
 assert.equal(db.evidence.size,5);
 assert.equal(db.events.length,eventCount);
 db.authorities.set('grant-komana-entry',{...stored,conditions:reorderedConditions});
 console.log('PASS_JSONB_MATERIAL_CONDITIONS_REJECTED');
 const invalid={...input,agreementSha256:sha('not-approved')};
 await assert.rejects(establishKomaasFoundation(invalid,client(db)),/CUSTODY_NOT_APPROVED/);
 assert.equal(db.events.length,eventCount);
 console.log('PASS_UNAPPROVED_INPUT_REJECTED');
 // Registration must consume all three issued IDs. Its existing serialization
 // transaction is exercised here with a live source implementation and fake DB.
 // Move logical clock to scheduled effective time without impersonation.
 const originalDate=global.Date;
 class FutureDate extends originalDate {constructor(...a){super(...(a.length?a:[originalDate.parse(effectiveAt)+1000]));}static now(){return originalDate.parse(effectiveAt)+1000;}static [Symbol.hasInstance](v){return v instanceof originalDate;}}
 global.Date=FutureDate;
 try {
   const accepted=await acceptIndividualDelegationWithClient({client:client(db),delegatedAuthorityIds:first.delegationIds});
   assert.equal(accepted.length,3);assert(accepted.every(x=>x.created));
   assert.equal(db.acceptances.size,3);
   const repeated=await acceptIndividualDelegationWithClient({client:client(db),delegatedAuthorityIds:first.delegationIds});
   assert(repeated.every(x=>!x.created));assert.equal(db.acceptances.size,3);
   console.log('PASS_EXISTING_REGISTRATION_THREE_ATOMIC_ACCEPTANCES_AND_REPLAY');
 } finally {global.Date=originalDate;}
}
main().catch(e=>{console.error(e);process.exitCode=1});
