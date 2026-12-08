'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const code=fs.readFileSync('src/domains/instruments/access/komaasFoundationalParticipation.ts','utf8');
const compiled=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};
new Function('exports','module','require',compiled)(mod.exports,mod,require);
const {KOMAAS_FOUNDATIONAL:K,resolveKomaasFoundationalParticipation:resolve}=mod.exports;
const {id,email}=K.recipients.komana;
const t=new Date('2026-12-04T14:00:00.000Z');
const pin='a'.repeat(64);
process.env.KOMAAS_FOUNDATIONAL_PARTICIPATION_ENABLED='true';
process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256=pin;
const timeline=[];
const db={domainEvent:{
  findFirst:async({where})=>{
    const candidates=timeline.filter(e=>e.streamId===where.streamId && (typeof where.eventType==='string'?e.eventType===where.eventType:where.eventType.in.includes(e.eventType)));
    if(!candidates.length)return null;
    return candidates.sort((a,b)=>Number(b.occurredAt)-Number(a.occurredAt)||b.id.localeCompare(a.id))[0];
  },
}};
const invite={id:'invitation-1',eventType:K.invited,streamId:id,occurredAt:new Date(t.getTime()-1000),
  payload:{invitationId:'invitation-1',userId:id,email,scope:K.scope,reference:K.reference,
   agreementSha256:pin,issuedAt:new Date(t.getTime()-1000).toISOString(),expiresAt:new Date(t.getTime()+30000).toISOString()},metadata:{}};
(async()=>{
 assert.equal((await resolve({client:db,userId:id,email,now:t})).stage,'DENIED');
 console.log('PASS_NO_INVITATION_DENIED');
 timeline.push(invite);
 assert.equal((await resolve({client:db,userId:id,email,now:t})).stage,'INVITED');
 console.log('PASS_INVITATION_AUTHENTICATION_ONLY');
 timeline.push({id:'ack-1',eventType:K.acknowledged,streamId:invite.id,occurredAt:t,
 payload:{userId:id,invitationId:invite.id,agreementSha256:pin,consent:'FOUNDATIONAL_WORKSPACE_ONLY'},
 metadata:{actorUserId:id,sessionId:'persisted-session'}});
 assert.equal((await resolve({client:db,userId:id,email,now:t})).stage,'ACKNOWLEDGED');
 console.log('PASS_ATTRIBUTABLE_FOUNDATIONAL_ACKNOWLEDGEMENT');
 assert.equal((await resolve({client:db,userId:id,email,now:new Date(t.getTime()+60000)})).stage,'ACKNOWLEDGED');
 process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256='b'.repeat(64);
 assert.equal((await resolve({client:db,userId:id,email,now:t})).stage,'DENIED');
 process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256=pin;
 console.log('PASS_DOCUMENT_FINGERPRINT_BOUND');
 timeline.push({id:'rev-1',eventType:K.revoked,streamId:id,occurredAt:new Date(t.getTime()+1000),payload:{},metadata:{}});
 assert.equal((await resolve({client:db,userId:id,email,now:new Date(t.getTime()+2000)})).stage,'DENIED');
 console.log('PASS_REVOCATION_DENIES_EXISTING_ACKNOWLEDGEMENT');
 assert.equal((await resolve({client:db,userId:'outsider',email,now:t})).stage,'DENIED');
 console.log('PASS_UNRELATED_IDENTITY_DENIED');
  // Exercise the real acknowledgment command with a serialized mock transaction.
  // Stale submission must not create an acknowledgment event.
  const loadCommand=(deps)=>{
    const content=fs.readFileSync('src/domains/instruments/commands/acknowledgeKomaasFoundationalParticipation.ts','utf8');
    const transpiled=ts.transpileModule(content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const target={exports:{}};
    new Function('exports','module','require',transpiled)(target.exports,target,name=>{
      if(Object.prototype.hasOwnProperty.call(deps,name))return deps[name];
      throw Error('UNEXPECTED_TEST_IMPORT '+name);
    });
    return target.exports.acknowledgeKomaasFoundationalParticipation;
  };
  const now=new Date();
  const inviteAt=new Date(now.getTime()-1000);
  const expiry=new Date(now.getTime()+600000);
  const makeInvite=(inviteId,digest,at=inviteAt)=>({
    id:inviteId,eventType:K.invited,streamId:id,occurredAt:at,
    payload:{invitationId:inviteId,userId:id,email,scope:K.scope,reference:K.reference,
      agreementSha256:digest,issuedAt:at.toISOString(),expiresAt:expiry.toISOString()},metadata:{}
  });
  timeline.length=0;
  const firstInvite=makeInvite('current-invitation-1',pin);
  timeline.push(firstInvite);
  let writes=0;
  const tx={
    session:{findFirst:async()=>({id:'persisted-session'})},
    $queryRaw:async()=>[{id}],
    domainEvent:{
      findFirst:db.domainEvent.findFirst,
      create:async({data})=>{
        writes++;
        const event={id:'new-ack-'+writes,...data};
        timeline.push(event);
        return {id:event.id};
      }
    }
  };
  const scopeVersion = 'fixture-consent-version';
  const scopeEvent = 'FIXTURE_NOMINATION_ACCEPTED';
  let target;
  const acknowledge=loadCommand({
    '../../institutions/french-ward/commercial/loe/resolveKomaasLoeNominationScope': {
      LOE_ACCEPTANCE_VERSION: scopeVersion,
      LOE_ACCEPTANCE_EVENT: scopeEvent,
      loadKomaasLoeAcceptanceTarget: async () => target,
      hasKomaasLoeScopedAcceptance: async () => timeline.some(event => event.eventType === scopeEvent),
      loeAcceptancePayload: scope => ({bindingId: scope.id, authorityId: scope.nominationAuthorityId}),
    },
    '@/infrastructure/db/prisma':{prisma:{$transaction:async fn=>fn(tx)}},
    '@/domains/auth/getPrincipal':{getPrincipal:async()=>({userId:id,email,sessionId:'persisted-session'})},
    '@/lib/auth/session':{getSessionFromCookie:async()=>({userId:id,persistedSessionId:'persisted-session'})},
    '../access/komaasFoundationalParticipation':mod.exports,
  });
  const replacement=makeInvite('replacement-invitation-2',pin,new Date(now.getTime()-500));
  timeline.push(replacement);
  await assert.rejects(acknowledge(firstInvite.id,pin),/FOUNDATIONAL_ORIENTATION_STALE/);
  assert.equal(writes,0);
  console.log('PASS_STALE_INVITATION_SUBMISSION_REJECTED_NO_ACK');
  const changedDigest='b'.repeat(64);
  process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256=changedDigest;
  const changed=makeInvite('replacement-agreement-3',changedDigest,new Date(now.getTime()-250));
  timeline.push(changed);
  await assert.rejects(acknowledge(replacement.id,pin),/FOUNDATIONAL_ORIENTATION_STALE/);
  assert.equal(writes,0);
  console.log('PASS_STALE_AGREEMENT_SUBMISSION_REJECTED_NO_ACK');
  const accepted=await acknowledge(changed.id,changedDigest);
  assert.equal(accepted.created,true);
  assert.equal(writes,1);
  assert.equal((await acknowledge(changed.id,changedDigest)).created,false);
  assert.equal(writes,1);
  await assert.rejects(acknowledge(firstInvite.id,pin),/FOUNDATIONAL_ORIENTATION_STALE/);
  assert.equal(writes,1);
  console.log('PASS_CURRENT_DOCUMENT_ACKNOWLEDGEMENT_IDEMPOTENT');
  target={requiresIndividualAcceptance:true, invitationId:changed.id, agreementSha256:changedDigest,
    id:'binding', nominationAuthorityId:'authority'};
  const scoped={bindingId:'binding', authorityId:'authority', version:scopeVersion};
  await assert.rejects(acknowledge(changed.id,changedDigest,{...scoped,authorityId:'other'}),/FOUNDATIONAL_ORIENTATION_STALE/);
  assert.equal(writes,1);
  await acknowledge(changed.id,changedDigest,scoped);
  await acknowledge(changed.id,changedDigest,scoped);
  assert.equal(writes,2);
  assert.equal(timeline.filter(event=>event.eventType===scopeEvent).length,1);
  console.log('PASS_SCOPED_NOMINATION_CONSENT_BOUND_AND_IDEMPOTENT');

})().catch(e=>{console.error(e);process.exitCode=1});
