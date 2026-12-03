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
})().catch(e=>{console.error(e);process.exitCode=1});
