import { prisma } from '@/infrastructure/db/prisma';
import { getPrincipal } from '@/domains/auth/getPrincipal';
import { getSessionFromCookie } from '@/lib/auth/session';
import { KOMAAS_FOUNDATIONAL, resolveKomaasFoundationalParticipation } from '../access/komaasFoundationalParticipation';
import type { Prisma } from '@axpt/source-authority-join';
/** Existing DomainEvent ledger and persisted AXPT session; no new acceptance table. */
export async function acknowledgeKomaasFoundationalParticipation() {
  const session=await getSessionFromCookie(); const principal=await getPrincipal();
  if (!session?.persistedSessionId || !principal || principal.userId!==session.userId || principal.sessionId!==session.persistedSessionId)
    throw Error('FOUNDATIONAL_SESSION_REQUIRED');
  const authorizedSessionId: string = session.persistedSessionId;
  const userId=principal.userId;
  return prisma.$transaction(async(tx:Prisma.TransactionClient)=>{
    const now=new Date();
    const active=await tx.session.findFirst({where:{id:authorizedSessionId,userId,status:'active',endedAt:null,invalidatedAt:null,expiresAt:{gt:now}},select:{id:true}});
    if(!active) throw Error('FOUNDATIONAL_SESSION_INVALID');
    const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`;
    if (locked.length!==1) throw Error('FOUNDATIONAL_IDENTITY_INVALID');
    const standing=await resolveKomaasFoundationalParticipation({client:tx,userId,email:principal.email,now});
    if (standing.stage==='ACKNOWLEDGED') return {created:false,invitationId:standing.invitationId};
    if (standing.stage!=='INVITED' || !standing.invitationId || !standing.agreementSha256) throw Error('FOUNDATIONAL_INVITATION_INVALID');
    const event=await tx.domainEvent.create({data:{
      streamType:KOMAAS_FOUNDATIONAL.streamType,streamId:standing.invitationId,
      eventType:KOMAAS_FOUNDATIONAL.acknowledged,eventVersion:1,
      payload:{userId,invitationId:standing.invitationId,agreementSha256:standing.agreementSha256,consent:'FOUNDATIONAL_WORKSPACE_ONLY'},
      metadata:{actorUserId:userId,sessionId:session.persistedSessionId,source:'komaas.foundational-orientation'},occurredAt:now,
    },select:{id:true}});
    return {created:true,id:event.id,invitationId:standing.invitationId};
  },{isolationLevel:'Serializable',timeout:15000});
}
