// Offline only. Run from the isolated source package root; no database or runtime activation.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), cp=require('node:child_process');
const ts=require(process.env.TYPESCRIPT_PATH||'typescript');
const root=path.resolve(__dirname,'../../..');
const base=path.join(root,'source/src/domains/instruments');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'kk1me-'));
function compile(src,dest){const r=ts.transpileModule(fs.readFileSync(src,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.equal(r.diagnostics.length,0);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,r.outputText);}
let n=0;const test=(name,fn)=>{fn();n++;console.log('PASS '+name)};
try {
  for(const folder of ['access','commands'])for(const f of fs.readdirSync(path.join(base,folder)))compile(path.join(base,folder,f),path.join(temp,folder,f.replace(/\.ts$/,'.js')));
  compile(path.join(base,'eventTypes.ts'),path.join(temp,'eventTypes.js'));
  compile(path.join(root,'evidence/eventTypes.parent.ts'),path.join(temp,'parentEvents.js'));
  // The constant below is taken from pinned canonical stream.ts. No runtime dependency on a database.
  fs.writeFileSync(path.join(temp,'stream.js'),'exports.INSTITUTIONAL_INSTRUMENT_STREAM_TYPE="INSTITUTIONAL_INSTRUMENT"');
  const {mapDelegationAcceptedEvent:accepted}=require(path.join(temp,'commands/acceptIndividualDelegationWithClient.js'));
  const {mapDelegationWithdrawnEvent:withdrawn}=require(path.join(temp,'commands/withdrawIndividualDelegationWithClient.js'));
  const old=require(path.join(temp,'parentEvents.js')).INSTRUMENT_EVENT_TYPE, current=require(path.join(temp,'eventTypes.js')).INSTRUMENT_EVENT_TYPE;
  const at=new Date('2026-11-29T01:00:00Z'),hash='a'.repeat(64);
  const d={instrumentId:'synthetic-instrument',delegatedAuthorityId:'synthetic-delegation',holderPartyId:'synthetic-holder',recipientUserId:'synthetic-recipient',issuerAuthorityId:'synthetic-issuer-authority',issuerPartyId:'synthetic-issuer-party',issuerUserId:'synthetic-issuer',acceptorAuthorityId:'synthetic-acceptor-authority',acceptorPartyId:'synthetic-acceptor-party',acceptedByUserId:'synthetic-acceptor',evidenceId:'synthetic-evidence',evidenceContentHash:hash,contractVersion:1,action:'ENTER_KOMAAS_CHAMBER',resourceReference:'/chambers/komaas',capability:'VIEW',issuedAt:at,acceptedAt:at,effectiveAt:at,expiresAt:null};
  const row={id:'synthetic-acceptance',instrumentId:d.instrumentId,delegatedAuthorityId:d.delegatedAuthorityId};
  const w={withdrawnAt:at,withdrawnByUserId:'synthetic-withdrawer',withdrawalAuthorityId:'synthetic-withdrawal-authority',withdrawalPartyId:'synthetic-withdrawal-party',withdrawalEvidenceId:'synthetic-withdrawal-evidence',withdrawalEvidenceHash:hash,withdrawalMode:'INSTITUTIONAL',withdrawalReason:'Synthetic decision'};
  test('legacy event vocabulary unchanged',()=>{for(const [k,v] of Object.entries(old))assert.equal(current[k],v);assert.equal(Object.keys(current).length,Object.keys(old).length+2)});
  test('acceptance canonical stream and event type',()=>{const e=accepted(row.id,d);assert.equal(e.streamType,'INSTITUTIONAL_INSTRUMENT');assert.equal(e.streamId,d.instrumentId);assert.equal(e.eventType,'INSTRUMENT_DELEGATION_ACCEPTED')});
  test('acceptance binds exact identity and evidence',()=>{const e=accepted(row.id,d);assert.equal(e.payload.acceptanceId,row.id);for(const k of ['delegatedAuthorityId','holderPartyId','recipientUserId','issuerAuthorityId','issuerPartyId','issuerUserId','acceptorAuthorityId','acceptorPartyId','evidenceId','evidenceContentHash','contractVersion','action','resourceReference','capability'])assert.equal(e.payload[k],d[k]);assert.equal(e.metadata.actorUserId,d.acceptedByUserId)});
  test('acceptance timestamp attribution',()=>{const e=accepted(row.id,d);assert.equal(e.occurredAt,at);assert.equal(e.payload.acceptedAt,at.toISOString());assert.equal(e.payload.expiresAt,null)});
  test('acceptance whitelist excludes arbitrary input',()=>{const e=accepted(row.id,{...d,token:'secret-fixture',metadata:'not-allowed'});assert.ok(!JSON.stringify(e).includes('secret-fixture'));assert.ok(!JSON.stringify(e).includes('not-allowed'))});
  test('withdrawal canonical stream and event type',()=>{const e=withdrawn(row,w);assert.equal(e.streamType,'INSTITUTIONAL_INSTRUMENT');assert.equal(e.streamId,row.instrumentId);assert.equal(e.eventType,'INSTRUMENT_DELEGATION_WITHDRAWN')});
  test('withdrawal exact identity and evidence attribution',()=>{const e=withdrawn(row,w);assert.equal(e.payload.acceptanceId,row.id);assert.equal(e.payload.delegatedAuthorityId,row.delegatedAuthorityId);for(const k of ['withdrawalAuthorityId','withdrawalPartyId','withdrawalEvidenceId','withdrawalEvidenceHash','withdrawalMode','withdrawalReason'])assert.equal(e.payload[k],w[k]);assert.equal(e.metadata.actorUserId,w.withdrawnByUserId)});
  test('withdrawal timestamp and whitelist',()=>{const e=withdrawn(row,{...w,token:'secret-fixture'});assert.equal(e.occurredAt,at);assert.equal(e.payload.withdrawnAt,at.toISOString());assert.ok(!JSON.stringify(e).includes('secret-fixture'))});
  // Source inspection, not execution of private persistence or transaction behavior.
  const a=fs.readFileSync(path.join(base,'commands/acceptIndividualDelegationWithClient.ts'),'utf8'), b=fs.readFileSync(path.join(base,'commands/withdrawIndividualDelegationWithClient.ts'),'utf8');
  test('acceptance guarded source: replay precedes creation and event append',()=>{const s=a.slice(a.indexOf('async function persistAcceptance'));const x=['requireQualifiedRoot();','plan.kind === "REPLAY"','tx.instrumentDelegationAcceptance.create','tx.domainEvent.create','return {id:row.id,created:true}'].map(k=>s.indexOf(k));assert.ok(x.every((v,i)=>v>=0&&(i===0||v>x[i-1])))});
  test('withdrawal guarded source: CAS succeeds before event append',()=>{const s=b.slice(b.indexOf('async function persistWithdrawal'));const x=['requireQualifiedRoot();','tx.instrumentDelegationAcceptance.updateMany','result.count!==1','tx.domainEvent.create','return {id:row.id,withdrawn:true}'].map(k=>s.indexOf(k));assert.ok(x.every((v,i)=>v>=0&&(i===0||v>x[i-1])))});
  console.log(`${n}/${n} PASS (8 synthetic projection/vocabulary checks; 2 source-order checks)`);
  for(const f of ['verify','verify-writers','verify-safeguards','verify-admission-binding']){const result=cp.spawnSync(process.execPath,[path.join(root,'evidence',f+'.cjs')],{cwd:root,encoding:'utf8',env:process.env});if(result.status!==0)throw Error(result.stderr||result.stdout||String(result.error));console.log(f+': '+result.stdout.trim().split('\n').at(-1));}
  console.log('Consolidated execution complete; not semantic TypeScript or PostgreSQL qualification.');
}finally{fs.rmSync(temp,{recursive:true,force:true})}
