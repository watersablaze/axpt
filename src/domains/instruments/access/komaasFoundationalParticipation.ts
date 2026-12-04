import type { PrismaClient } from '@prisma/client';
import type { Prisma } from '@axpt/source-authority-join';

/** Executive revised basic-workspace admission; deliberately grants no
 * institutional delegation, LOE competence or transactional authority. */
export const KOMAAS_FOUNDATIONAL = {
  streamType: 'KOMAAS_FOUNDATIONAL_PARTICIPATION',
  invited: 'KOMAAS_FOUNDATIONAL_INVITED',
  revoked: 'KOMAAS_FOUNDATIONAL_REVOKED',
  acknowledged: 'KOMAAS_FOUNDATIONAL_ACKNOWLEDGED',
  scope: 'KOMAAS_FOUNDATIONAL_WORKSPACE_VIEW',
  reference: 'KG-FWI-PA-2026-001',
  recipients: {
    komana: {id:'cmx7x58k20000la08v2t2p2mm',email:'komaasgroup@gmail.com'},
    jamal: {id:'cmupfj29f0000l404b9w2i64v',email:'jward@axpt.io'},
  },
} as const;

type Client = Pick<PrismaClient,'domainEvent'>;
type Event = {id:string; eventType:string; streamId:string; payload:Prisma.JsonValue; metadata:Prisma.JsonValue; occurredAt:Date};
const rec = (v: unknown): v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const hex = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const validDate = (v: unknown): v is string => typeof v==='string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString()===v;
export const participant = (userId:string,email:string) => Object.values(KOMAAS_FOUNDATIONAL.recipients)
  .some(p=>p.id===userId && p.email===email);
export type FoundationalState = {stage:'DENIED'|'INVITED'|'ACKNOWLEDGED'; invitationId?:string; agreementSha256?:string; reason:string};
export async function resolveKomaasFoundationalParticipation({client,userId,email,now=new Date()}: {
  client:Client; userId:string; email:string; now?:Date;
}):Promise<FoundationalState> {
  const deny = (reason:string):FoundationalState => ({stage:'DENIED',reason});
  if (process.env.KOMAAS_FOUNDATIONAL_PARTICIPATION_ENABLED!=='true' ||
      !participant(userId,email) || !Number.isFinite(now.getTime())) return deny('NOT_ELIGIBLE');
  const pin=process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256;
  if (!hex(pin)) return deny('AGREEMENT_NOT_PINNED');
  const latest = await client.domainEvent.findFirst({
    where:{streamType:KOMAAS_FOUNDATIONAL.streamType,streamId:userId,
      eventType:{in:[KOMAAS_FOUNDATIONAL.invited,KOMAAS_FOUNDATIONAL.revoked]}},
    orderBy:[{occurredAt:'desc'},{id:'desc'}],
    select:{id:true,eventType:true,streamId:true,payload:true,metadata:true,occurredAt:true},
  });
  if (!latest) return deny('NO_ACTIVE_INVITATION');
  if (latest.eventType === KOMAAS_FOUNDATIONAL.revoked) return deny('INVITATION_REVOKED');
  if (latest.eventType !== KOMAAS_FOUNDATIONAL.invited || !rec(latest.payload)) return deny('INVITATION_INVALID');
  const p=latest.payload;
  if (p.userId!==userId || p.email!==email || p.scope!==KOMAAS_FOUNDATIONAL.scope ||
      p.agreementSha256!==pin || p.reference!==KOMAAS_FOUNDATIONAL.reference ||
      typeof p.invitationId!=='string' || p.invitationId!==latest.id ||
      !validDate(p.expiresAt) || !validDate(p.issuedAt) ||
      latest.occurredAt.getTime()>now.getTime()) return deny('INVITATION_INVALID');
  const receipt = await client.domainEvent.findFirst({
    where:{streamType:KOMAAS_FOUNDATIONAL.streamType,
      streamId:latest.id,eventType:KOMAAS_FOUNDATIONAL.acknowledged},
    orderBy:[{occurredAt:'asc'},{id:'asc'}],
    select:{id:true,eventType:true,streamId:true,payload:true,metadata:true,occurredAt:true},
  });
  if (receipt) {
    if (!rec(receipt.payload) || !rec(receipt.metadata) ||
        receipt.payload.userId!==userId || receipt.payload.invitationId!==latest.id ||
        receipt.payload.agreementSha256!==pin || receipt.payload.consent!=='FOUNDATIONAL_WORKSPACE_ONLY' ||
        receipt.metadata.actorUserId!==userId ||
        typeof receipt.metadata.sessionId!=='string' || !receipt.metadata.sessionId ||
        receipt.occurredAt.getTime()<latest.occurredAt.getTime() ||
        receipt.occurredAt.getTime()>now.getTime() ||
        receipt.occurredAt.getTime()>Date.parse(p.expiresAt)) return deny('ACKNOWLEDGEMENT_INVALID');
    return {stage:'ACKNOWLEDGED',invitationId:latest.id,agreementSha256:pin,reason:'FOUNDATIONAL_WORKSPACE_ADMITTED'};
  }
  if (Date.parse(p.expiresAt)<=now.getTime()) return deny('INVITATION_EXPIRED');
  return {stage:'INVITED',invitationId:latest.id,agreementSha256:pin,reason:'ACKNOWLEDGEMENT_REQUIRED'};
}
