import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';
import type { Prisma } from '@axpt/source-authority-join';
import { getPrincipal } from '@/domains/auth/getPrincipal';
import { PERMISSIONS } from '@/domains/auth/permissions';
import { getSessionFromCookie } from '@/lib/auth/session';

const EMAIL = 'komaasgroup@gmail.com';
const DISPLAY = 'King Komana';
const USERNAME = `institutional-${createHash('sha256').update(EMAIL).digest('hex').slice(0,24)}`;

/** Identity provisioning only. No role, institutional access grant or Chamber standing. */
export async function ensureKomaasParticipantIdentity(client: Pick<PrismaClient, '$transaction'>) {
  if (process.env.KOMAAS_FOUNDATIONAL_IDENTITY_ENABLED !== 'true')
    throw new Error('KOMAAS_IDENTITY_DISABLED');
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal ||
      session.userId !== principal.userId || session.persistedSessionId !== principal.sessionId ||
      !principal.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH))
    throw new Error('KOMAAS_IDENTITY_UNAUTHORIZED');
  const registrar = principal.userId;
  const sessionId = session.persistedSessionId;
  // Follow existing instrument identity's unusable credential policy.
  const passwordHash = await bcrypt.hash(randomBytes(48).toString('base64url'), 12);
  return client.$transaction(async (tx: Prisma.TransactionClient) => {
    const now = new Date();
    const active = await tx.session.findFirst({
      where: {id:sessionId,userId:registrar,status:'active',endedAt:null,
        invalidatedAt:null,expiresAt:{gt:now}},select:{id:true}
    });
    if (!active) throw new Error('KOMAAS_IDENTITY_UNAUTHORIZED');
    await tx.$queryRaw<{ acquired: number }[]>`
      SELECT 1::integer AS acquired
      FROM pg_advisory_xact_lock(
        hashtextextended(${EMAIL}, 0)
      )
    `;
    const matches = await tx.user.findMany({
      where:{email:{equals:EMAIL,mode:'insensitive'}},
      take:2,
      select:{id:true,email:true,username:true,displayName:true,name:true,isAdmin:true}
    });
    if (matches.length > 1 || (matches[0] && matches[0].email !== EMAIL))
      throw new Error('KOMAAS_IDENTITY_EMAIL_COLLISION');
    const existing = matches[0];
    if (existing) {
      if (existing.isAdmin ||
          (existing.displayName && existing.displayName !== DISPLAY) ||
          (existing.name && existing.name !== DISPLAY))
        throw new Error('KOMAAS_IDENTITY_EXISTING_ACCOUNT_CONFLICT');
      return {userId:existing.id,email:existing.email,created:false};
    }
    const usernameOwner = await tx.user.findUnique({
      where:{username:USERNAME},select:{id:true,email:true}
    });
    if (usernameOwner) throw new Error('KOMAAS_IDENTITY_USERNAME_COLLISION');
    const user = await tx.user.create({
      data:{username:USERNAME,email:EMAIL,passwordHash,name:DISPLAY,displayName:DISPLAY,
        isAdmin:false,viewedDocs:[],metadata:{identityClass:'INSTITUTIONAL_EXTERNAL',
          source:'komaas.foundational-identity',loginEnabled:false}},
      select:{id:true,email:true}
    });
    await tx.domainEvent.create({data:{
      streamType:'INSTITUTIONAL_IDENTITY',streamId:user.id,
      eventType:'KOMAAS_FOUNDATIONAL_PARTICIPANT_IDENTITY_PREPARED',
      payload:{userId:user.id,email:EMAIL,authorityGranted:false},
      metadata:{actorUserId:registrar,source:'komaas.foundational-identity'},
      occurredAt:now
    }});
    return {userId:user.id,email:user.email,created:true};
  },{isolationLevel:'Serializable',timeout:15000});
}
