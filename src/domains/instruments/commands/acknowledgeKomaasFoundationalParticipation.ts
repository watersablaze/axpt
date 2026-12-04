import {
  hasKomaasLoeScopedAcceptance, loadKomaasLoeAcceptanceTarget,
  LOE_ACCEPTANCE_EVENT, LOE_ACCEPTANCE_VERSION, loeAcceptancePayload,
} from "../../institutions/french-ward/commercial/loe/resolveKomaasLoeNominationScope";
import { prisma } from '@/infrastructure/db/prisma';
import { getPrincipal } from '@/domains/auth/getPrincipal';
import { getSessionFromCookie } from '@/lib/auth/session';
import { KOMAAS_FOUNDATIONAL, resolveKomaasFoundationalParticipation } from '../access/komaasFoundationalParticipation';
import type { Prisma } from '@axpt/source-authority-join';
/** Existing DomainEvent ledger and persisted AXPT session; no new acceptance table. */
export async function acknowledgeKomaasFoundationalParticipation(displayedInvitationId:string,displayedAgreementSha256:string, scoped?: {
  bindingId: string; authorityId: string; version: string;
}) {
  if (!displayedInvitationId || displayedInvitationId.trim()!==displayedInvitationId ||
      !/^[0-9a-f]{64}$/.test(displayedAgreementSha256))
    throw Error('FOUNDATIONAL_ORIENTATION_STALE');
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
    // The User lock serializes this check with administrator invite/revoke.
    // Never consent to a replacement version not shown on the submitted form.
    if (standing.invitationId!==displayedInvitationId ||
        standing.agreementSha256!==displayedAgreementSha256 ||
        (standing.stage!=='INVITED' && standing.stage!=='ACKNOWLEDGED'))
      throw Error('FOUNDATIONAL_ORIENTATION_STALE');
    if (scoped) {
      const target = await loadKomaasLoeAcceptanceTarget(tx, userId, now);
      if (!target?.requiresIndividualAcceptance || target.invitationId !== standing.invitationId ||
          target.agreementSha256 !== standing.agreementSha256 || target.id !== scoped.bindingId ||
          target.nominationAuthorityId !== scoped.authorityId || scoped.version !== LOE_ACCEPTANCE_VERSION) {
        throw Error('FOUNDATIONAL_ORIENTATION_STALE');
      }
      if (!await hasKomaasLoeScopedAcceptance(tx, target, now)) {
        await tx.domainEvent.create({ data: {
          streamType: KOMAAS_FOUNDATIONAL.streamType, streamId: target.invitationId,
          eventType: LOE_ACCEPTANCE_EVENT, eventVersion: 1, occurredAt: now,
          payload: loeAcceptancePayload(target),
          metadata: { actorUserId: userId, sessionId: authorizedSessionId, source: 'komaas.foundational-orientation' },
        } });
      }
    }
    if (standing.stage==='ACKNOWLEDGED') return {created:false,invitationId:standing.invitationId};
    const event=await tx.domainEvent.create({data:{
      streamType:KOMAAS_FOUNDATIONAL.streamType,streamId:standing.invitationId,
      eventType:KOMAAS_FOUNDATIONAL.acknowledged,eventVersion:1,
      payload:{userId,invitationId:standing.invitationId,agreementSha256:standing.agreementSha256,consent:'FOUNDATIONAL_WORKSPACE_ONLY'},
      metadata:{actorUserId:userId,sessionId:session.persistedSessionId,source:'komaas.foundational-orientation'},occurredAt:now,
    },select:{id:true}});
    return {created:true,id:event.id,invitationId:standing.invitationId};
  },{isolationLevel:'Serializable',timeout:15000});
}
