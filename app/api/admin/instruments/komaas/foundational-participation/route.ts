import { KOMAAS_INVITATION_VALIDITY_MS } from "@/domains/instruments/access/komaasInvitationValidity";
import { randomUUID } from 'node:crypto';
import { prisma } from '@/infrastructure/db/prisma';
import { getPrincipal } from '@/domains/auth/getPrincipal';
import { getSessionFromCookie } from '@/lib/auth/session';
import { isSameOriginMutation } from '@/domains/auth/isSameOriginMutation';
import { PERMISSIONS } from '@/domains/auth/permissions';
import { KOMAAS_FOUNDATIONAL, resolveKomaasFoundationalParticipation } from '@/domains/instruments/access/komaasFoundationalParticipation';
import type { Prisma } from '@axpt/source-authority-join';
import {
  dispatchKomaasPersonalEntrance,
} from "@/domains/auth/recipientEntrance/komaasPersonalDispatch";

const headers={'Cache-Control':'no-store'};
export async function POST(request:Request):Promise<Response> {
  if (!isSameOriginMutation(request)) return Response.json({error:'INVALID_ORIGIN'},{status:403,headers});
  if (process.env.KOMAAS_FOUNDATIONAL_PARTICIPATION_ENABLED!=='true') return Response.json({error:'PARTICIPATION_DISABLED'},{status:503,headers});
  const session=await getSessionFromCookie(); const principal=await getPrincipal();
  if (!session?.persistedSessionId || !principal || principal.userId!==session.userId ||
      principal.sessionId!==session.persistedSessionId || !principal.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH))
    return Response.json({error:'UNAUTHORIZED'},{status:403,headers});
  const authorizedSessionId: string = session.persistedSessionId;
  const body:unknown=await request.json().catch(()=>null);
  if (!body || typeof body!=='object' || Array.isArray(body)) return Response.json({error:'INVALID_INPUT'},{status:400,headers});
  const {person,action} = body as Record<string,unknown>;
  if ((person!=='komana' && person!=='jamal') || (action!=='INVITE' && action!=='REVOKE' && action!=='DISPATCH') || Object.keys(body).length!==2)
    return Response.json({error:'INVALID_INPUT'},{status:400,headers});
  if (action === 'DISPATCH') {
    if (person !== 'komana') {
      return Response.json(
        {error:'INVALID_INPUT'},
        {status:400,headers},
      );
    }

    try {
      const outcome = await dispatchKomaasPersonalEntrance({
        administrativeAuthority: {
          userId: principal.userId,
          sessionId: authorizedSessionId,
        },
        async confirmAdministrativeAuthority() {
          const currentSession = await getSessionFromCookie();
          const currentPrincipal = await getPrincipal();

          if (
            !currentSession?.persistedSessionId ||
            !currentPrincipal ||
            currentSession.persistedSessionId !== authorizedSessionId ||
            currentPrincipal.sessionId !== authorizedSessionId ||
            currentPrincipal.userId !== principal.userId ||
            currentSession.userId !== principal.userId ||
            !currentPrincipal.permissions.includes(
              PERMISSIONS.SYSTEM_MANAGE_AUTH,
            )
          ) {
            return false;
          }

          const active = await prisma.session.findFirst({
            where: {
              id: authorizedSessionId,
              userId: principal.userId,
              status: 'active',
              endedAt: null,
              invalidatedAt: null,
              expiresAt: {gt:new Date()},
            },
            select: {id:true},
          });

          return Boolean(active);
        },
      });

      const status =
        outcome === 'PROVIDER_ACCEPTED' ? 200 :
        outcome === 'DELIVERY_UNKNOWN' ? 202 :
        outcome === 'DISABLED' ||
        outcome === 'TRANSPORT_UNAVAILABLE' ? 503 :
        409;

      return Response.json({outcome},{status,headers});
    } catch {
      return Response.json(
        {outcome:'DISPATCH_UNCONFIRMED'},
        {status:409,headers},
      );
    }
  }

  const target=KOMAAS_FOUNDATIONAL.recipients[person];
  const pin=process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256;
  if (!pin || !/^[0-9a-f]{64}$/.test(pin)) return Response.json({error:'AGREEMENT_NOT_APPROVED'},{status:409,headers});
  try {
    const result=await prisma.$transaction(async(tx:Prisma.TransactionClient)=>{
      const now=new Date();
      const active=await tx.session.findFirst({where:{id:authorizedSessionId,userId:principal.userId,status:'active',endedAt:null,invalidatedAt:null,expiresAt:{gt:now}},select:{id:true}});
      if (!active) throw Error('ADMIN_SESSION_INVALID');
      // All administrators and participant acknowledgments serialize on User.
      const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "User" WHERE "id"=${target.id} AND email=${target.email} FOR UPDATE`;
      if (locked.length!==1) throw Error('CANONICAL_IDENTITY_MISMATCH');
      const existing=await resolveKomaasFoundationalParticipation({client:tx,userId:target.id,email:target.email,now});
      if (action==='INVITE' && existing.stage!=='DENIED') return {userId:target.id,stage:existing.stage,invitationId:existing.invitationId,invitationUrl:'/login?next=%2Fchambers%2Fkomaas',created:false};
      const eventId=randomUUID();
      await tx.domainEvent.create({data:{
        id:eventId,streamType:KOMAAS_FOUNDATIONAL.streamType,streamId:target.id,
        eventType:action==='INVITE'?KOMAAS_FOUNDATIONAL.invited:KOMAAS_FOUNDATIONAL.revoked,
        eventVersion:1,occurredAt:now,
        payload: action==='INVITE' ? {invitationId:eventId,userId:target.id,email:target.email,scope:KOMAAS_FOUNDATIONAL.scope,
          reference:KOMAAS_FOUNDATIONAL.reference,agreementSha256:pin,issuedAt:now.toISOString(),expiresAt:new Date(now.getTime()+KOMAAS_INVITATION_VALIDITY_MS).toISOString()}
          : {userId:target.id,reason:'ADMINISTRATIVE_REVOCATION'},
        metadata:{actorUserId:principal.userId,source:'komaas.foundational-participation'},
      }});
      return {userId:target.id,stage:action==='INVITE'?'INVITED':'REVOKED',invitationId:action==='INVITE'?eventId:null,invitationUrl:action==='INVITE'?'/login?next=%2Fchambers%2Fkomaas':null,created:true};
    },{isolationLevel:'Serializable',timeout:15000});
    return Response.json(result,{headers});
  }catch{return Response.json({error:'PARTICIPATION_NOT_CONFIRMED'},{status:409,headers});}
}
