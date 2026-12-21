// Transactional authorization and custody context resolution. No storage or receipt writes.
import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@axpt/source-authority-join";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { credentialPattern, administrativeContextLifetimeMs, uuid, type ReceptionScope } from "./contract";

import { ReceptionDenied } from "./diagnostic-contract";

type Tx = Prisma.TransactionClient;
export type IntakeActor = { userId: string; sessionId?: string | null };
const hash = (value:string) => createHash("sha256").update(value).digest("hex");
export async function lockOperator(tx:Tx,actor:IntakeActor) {
  if(!actor.userId || !actor.sessionId) throw Error("Access unavailable");
  const sessions=await tx.$queryRaw<{id:string}[]>`
    SELECT id FROM "Session" WHERE id=${actor.sessionId} AND "userId"=${actor.userId}
      AND status='active' AND "endedAt" IS NULL AND "invalidatedAt" IS NULL
      AND "expiresAt" > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') FOR SHARE`;
  if(!sessions.length) throw Error("Access unavailable");
  const roles=await tx.$queryRaw<{key:string}[]>`
    SELECT r.key FROM "UserRole" ur JOIN "Role" r ON r.id=ur."roleId"
    WHERE ur."userId"=${actor.userId} AND ur."isActive"=true AND ur."revokedAt" IS NULL FOR SHARE OF ur,r`;
  const perms=await tx.$queryRaw<{key:string}[]>`
    SELECT p.key FROM "UserRole" ur JOIN "RolePermission" rp ON rp."roleId"=ur."roleId"
    JOIN "Permission" p ON p.id=rp."permissionId"
    WHERE ur."userId"=${actor.userId} AND ur."isActive"=true AND ur."revokedAt" IS NULL FOR SHARE OF ur,rp,p`;
  if(!isAdmin({roles:roles.map(r=>r.key),permissions:perms.map(p=>p.key)}) ||
    !perms.some(p=>p.key===PERMISSIONS.SYSTEM_MANAGE_AUTH)) throw Error("Access unavailable");
}
// Active recognized standing, locked against concurrent standing termination.
export async function recognized(tx: Tx, userId: string) {
  const participants = await tx.$queryRaw<{displayName: string}[]>`
    SELECT "displayName" FROM "FrenchWardInstitutionalParticipant" WHERE "userId" = ${userId}
      AND status='ACTIVE' AND "endedAt" IS NULL AND "recognizedAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') FOR SHARE`;
  const officers = await tx.$queryRaw<{displayName: string}[]>`
    SELECT "displayName" FROM "FrenchWardGoverningOfficer" WHERE "userId" = ${userId}
      AND status='ACTIVE' AND "endedAt" IS NULL AND "recognizedAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') FOR SHARE`;
  return officers[0] ?? participants[0] ?? null;
}
export async function getGrant(tx: Tx, authorization: string | null, scope:ReceptionScope="FRENCH_WARD") {
  const credential = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!credentialPattern.test(credential)) throw new ReceptionDenied("INVITATION_STANDING_DENIED","Access unavailable");
  const rows = await tx.$queryRaw<{id: string}[]>`
    SELECT id FROM "FrenchWardDropGrant" WHERE "credentialHash" = ${hash(credential)} AND "originKind"='RECIPIENT_INVITATION' AND "receptionScope"::text=${scope} FOR UPDATE`;
  if (!rows[0]) throw new ReceptionDenied("INVITATION_STANDING_DENIED","Access unavailable");
  return activeGrant(tx,rows[0].id,scope);
}
export async function activeGrant(tx:Tx,id:string,scope:ReceptionScope="FRENCH_WARD") {
  const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "FrenchWardDropGrant" WHERE id=${id} AND "receptionScope"::text=${scope} FOR UPDATE`;
  if(!rows.length) throw new ReceptionDenied("INVITATION_STANDING_DENIED","Access unavailable");
  const grant = await tx.frenchWardDropGrant.findUniqueOrThrow({where:{id}});
  if (grant.receptionScope!==scope || grant.originKind!=="RECIPIENT_INVITATION" || !grant.recipientUserId || grant.revokedAt || grant.expiresAt.getTime() <= Date.now()) throw new ReceptionDenied("INVITATION_STANDING_DENIED","Access unavailable");
  if(scope==="FRENCH_WARD"){
    if(!(await recognized(tx, grant.recipientUserId)))throw new ReceptionDenied("INVITATION_STANDING_DENIED","Access unavailable");
  }else{
    // The administrator's explicit, expiring invitation is reception-only standing.
    // The bearer is attributed to the named invitee, not an authenticated session.
    if(grant.verificationMethod!=="INVITATION_POSSESSION" || !grant.institutionReference || !grant.institutionName || !grant.representativeCapacity || !grant.recognitionBasis || !grant.invitedEmail || grant.issuedAt>new Date())throw new ReceptionDenied("INVITATION_STANDING_DENIED","Access unavailable");
    const users=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "User" WHERE id=${grant.recipientUserId} AND email=${grant.invitedEmail} FOR SHARE`;
    if(!users.length)throw new ReceptionDenied("INVITATION_STANDING_DENIED","Access unavailable");
  }
  return grant;
}

// Serialize context creation per principal using the existing User row.
// One context per rolling 24-hour window, including cancelled contexts.
// Cancellation cannot refresh the associated quota or verification budget.
export async function openAdministrativeContext(tx:Tx,actor:IntakeActor) {
  await lockOperator(tx,actor);
  const owner=await tx.$queryRaw<{id:string}[]>`
    SELECT id FROM "User" WHERE id=${actor.userId} FOR UPDATE`;
  if(!owner.length) throw Error("Access unavailable");
  const previous=await tx.frenchWardDropGrant.findFirst({
    where:{receptionScope:"FRENCH_WARD",originKind:"ADMINISTRATIVE_INTAKE",issuedByUserId:actor.userId},
    orderBy:[{issuedAt:"desc"},{id:"desc"}],
  });
  const now=new Date();
  if(previous && previous.expiresAt>now) {
    if(previous.revokedAt) throw Error("Cancelled intake window");
    return {id:previous.id,expiresAt:previous.expiresAt};
  }
  const context=await tx.frenchWardDropGrant.create({data:{
    id:randomUUID(), originKind:"ADMINISTRATIVE_INTAKE", issuedByUserId:actor.userId,
    issuedAt:now, expiresAt:new Date(now.getTime()+administrativeContextLifetimeMs),
  }});
  return {id:context.id,expiresAt:context.expiresAt};
}

async function ownedAdministrativeContext(tx:Tx,actor:IntakeActor,id:string) {
  if(!uuid.test(id)) throw Error("Access unavailable");
  await lockOperator(tx,actor);
  // The same parent row is locked for reservation, verification admission and cancellation.
  const rows=await tx.$queryRaw<{id:string}[]>`
    SELECT id FROM "FrenchWardDropGrant"
    WHERE id=${id} AND "receptionScope"='FRENCH_WARD' AND "originKind"='ADMINISTRATIVE_INTAKE' AND "issuedByUserId"=${actor.userId}
    FOR UPDATE`;
  if(!rows.length) throw Error("Access unavailable");
  return tx.frenchWardDropGrant.findUniqueOrThrow({where:{id}});
}

export async function activeAdministrativeContext(tx:Tx,actor:IntakeActor,id:string) {
  const context=await ownedAdministrativeContext(tx,actor,id);
  if(context.revokedAt || context.expiresAt<=new Date()) throw Error("Access unavailable");
  return context;
}

export async function cancelAdministrativeContext(tx:Tx,actor:IntakeActor,id:string) {
  const context=await ownedAdministrativeContext(tx,actor,id);
  if(context.revokedAt) return {changed:false};
  if(context.expiresAt<=new Date()) throw Error("Access unavailable");
  await tx.frenchWardDropGrant.update({where:{id},data:{revokedAt:new Date(),revokedByUserId:actor.userId}});
  return {changed:true};
}

export async function fileForAdministrativeContext(tx:Tx,actor:IntakeActor,contextId:string,id:string) {
  if(!uuid.test(id)) throw Error("File unavailable");
  const context=await activeAdministrativeContext(tx,actor,contextId);
  const file=await tx.frenchWardDropFile.findFirst({where:{id,grantId:context.id}});
  if(!file) throw Error("File unavailable");
  return file;
}
