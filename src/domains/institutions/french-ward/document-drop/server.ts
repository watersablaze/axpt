import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { get, head, BlobNotFoundError } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import type { Prisma } from "@axpt/source-authority-join";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { getSessionFromCookie } from "@/lib/auth/session";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { credentialPattern, grantLifetimeMs, uploadLifetimeMs, maxGrantFiles, maxGrantBytes, parseFile, dropEnabled } from "./contract";
import { verifyDropBlob, VerificationDeadline, VerificationRejected, verificationDeadlineMs, verificationLeaseMarginMs, probeDropBlob, metadataProbeDeadlineMs, metadataProbeSlotMs, maxMetadataProbes } from "./verification";

export const noStore = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
type Tx = Prisma.TransactionClient;
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export async function operator() {
  if (!dropEnabled()) return null;
  const [actor, session] = await Promise.all([getPrincipal(), getSessionFromCookie()]);
  return actor && session?.persistedSessionId && session.userId === actor.userId && session.persistedSessionId === actor.sessionId &&
    isAdmin(actor) && actor.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH) ? actor : null;
}
type Operator = NonNullable<Awaited<ReturnType<typeof operator>>>;
async function lockOperator(tx:Tx,actor:Operator) {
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
export async function revokeGrant(actor:Operator,id:string) {
  return prisma.$transaction(async tx=>{await lockOperator(tx,actor);return tx.frenchWardDropGrant.updateMany({where:{id,revokedAt:null},data:{revokedAt:new Date(),revokedByUserId:actor.userId}});});
}
export async function acknowledgeFile(actor:Operator,id:string) {
  return prisma.$transaction(async tx=>{await lockOperator(tx,actor);return tx.frenchWardDropFile.updateMany({where:{id,receivedAt:{not:null},reviewedAt:null},data:{reviewedAt:new Date(),reviewedByUserId:actor.userId}});});
}
// Active recognized standing, locked against concurrent standing termination.
async function recognized(tx: Tx, userId: string) {
  const participants = await tx.$queryRaw<{displayName: string}[]>`
    SELECT "displayName" FROM "FrenchWardInstitutionalParticipant" WHERE "userId" = ${userId}
      AND status='ACTIVE' AND "endedAt" IS NULL AND "recognizedAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') FOR SHARE`;
  const officers = await tx.$queryRaw<{displayName: string}[]>`
    SELECT "displayName" FROM "FrenchWardGoverningOfficer" WHERE "userId" = ${userId}
      AND status='ACTIVE' AND "endedAt" IS NULL AND "recognizedAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') FOR SHARE`;
  return officers[0] ?? participants[0] ?? null;
}
async function getGrant(tx: Tx, authorization: string | null) {
  const credential = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!credentialPattern.test(credential)) throw Error("Access unavailable");
  const rows = await tx.$queryRaw<{id: string}[]>`
    SELECT id FROM "FrenchWardDropGrant" WHERE "credentialHash" = ${hash(credential)} FOR UPDATE`;
  if (!rows[0]) throw Error("Access unavailable");
  return activeGrant(tx,rows[0].id);
}
async function activeGrant(tx:Tx,id:string) {
  await tx.$queryRaw`SELECT id FROM "FrenchWardDropGrant" WHERE id=${id} FOR UPDATE`;
  const grant = await tx.frenchWardDropGrant.findUniqueOrThrow({where:{id}});
  if (grant.revokedAt || grant.expiresAt.getTime() <= Date.now() || !(await recognized(tx, grant.recipientUserId))) throw Error("Access unavailable");
  return grant;
}
export async function checkGrant(auth: string | null) {
  return prisma.$transaction(async tx => { await getGrant(tx,auth); return true; });
}
export async function issueGrant(userId: string, actor: Operator) {
  return prisma.$transaction(async tx => {
    await lockOperator(tx,actor);
    const who = await recognized(tx,userId);
    if (!who) throw Error("No recognized French-Ward recipient");
    const secret = randomBytes(32).toString("hex");
    const now = new Date();
    const grant = await tx.frenchWardDropGrant.create({data:{
      id:randomUUID(), recipientUserId:userId, recipientName:who.displayName, credentialHash:hash(secret),
      issuedByUserId:actor.userId, issuedAt:now, expiresAt:new Date(now.getTime()+grantLifetimeMs),
    }});
    return { id:grant.id, link:"https://www.axpt.io/french-ward/drop#"+secret, expiresAt:grant.expiresAt };
  });
}
export async function reserve(auth: string | null, raw: unknown) {
  const item = parseFile(raw);
  return prisma.$transaction(async tx => {
    const grant = await getGrant(tx,auth);
    const existing = await tx.frenchWardDropFile.findUnique({where:{id:item.id}});
    if (existing && (existing.grantId !== grant.id || Object.keys(item).some(k => existing[k as keyof typeof item] !== item[k as keyof typeof item]))) throw Error("File reference conflict");
    if (existing?.receivedAt) return {received:true, id:item.id};
    if (existing?.rejectedAt) return {received:false,rejected:true,id:item.id};
    if (existing && existing.verificationAttempts >= 3) throw Error("File unavailable");
    const now = new Date();
    const expires = new Date(Math.min(now.getTime()+uploadLifetimeMs,grant.expiresAt.getTime()));
    const storageKey = "french-ward/drop/v1/"+grant.id+"/"+item.id;
    if (!existing) {
      const total = await tx.frenchWardDropFile.aggregate({where:{grantId:grant.id},_count:{id:true},_sum:{byteLength:true}});
      if (total._count.id >= maxGrantFiles || (total._sum.byteLength ?? 0)+item.byteLength > maxGrantBytes) throw Error("Intake limit reached");
      await tx.frenchWardDropFile.create({data:{...item,grantId:grant.id,storageKey,reservedAt:now,tokenExpiresAt:expires}});
    } else {
      await tx.frenchWardDropFile.update({where:{id:item.id},data:{tokenExpiresAt:expires}});
    }
    const token = await generateClientTokenFromReadWriteToken({
      pathname:storageKey, allowedContentTypes:[item.mediaType], maximumSizeInBytes:item.byteLength,
      validUntil:expires.getTime(), addRandomSuffix:false, allowOverwrite:false, cacheControlMaxAge:60,
    });
    return {id:item.id,storageKey,token,mediaType:item.mediaType,received:false,existing:Boolean(existing)};
  });
}
async function fileForGrant(tx:Tx, auth:string|null, id:string) {
  const grant = await getGrant(tx,auth);
  const file = await tx.frenchWardDropFile.findFirst({where:{id,grantId:grant.id}});
  if (!file) throw Error("File unavailable");
  return file;
}
export async function finalize(auth:string|null,id:string) {
  return confirmFile(id,tx=>fileForGrant(tx,auth,id));
}
export async function reconcileFile(actor:Operator,id:string) {
  return confirmFile(id,async tx=>{
    await lockOperator(tx,actor);
    const file=await tx.frenchWardDropFile.findUniqueOrThrow({where:{id}});
    await activeGrant(tx,file.grantId);
    return tx.frenchWardDropFile.findUniqueOrThrow({where:{id}});
  },actor.userId);
}
type DropFile = Awaited<ReturnType<typeof fileForGrant>>;
async function checkVerificationBudget(tx:Tx,current:DropFile) {
  if(current.verificationAttempts>=3 || (current.verificationLeaseExpiresAt && current.verificationLeaseExpiresAt>new Date()))
    throw Error("Verification unavailable");
  const rows=await tx.$queryRaw<{work:bigint}[]>`
    SELECT COALESCE(SUM("byteLength"::bigint * "verificationAttempts"),0)::bigint AS work
    FROM "FrenchWardDropFile" WHERE "grantId"=${current.grantId}`;
  if(rows[0].work+BigInt(current.byteLength)>BigInt(maxGrantBytes)*BigInt(3))throw Error("Verification limit reached");
}
async function objectPresent(key:string,abortSignal:AbortSignal) {
  try {
    const metadata=await head(key,{abortSignal});
    if(metadata.pathname!==key)throw Error("Storage identity mismatch");
    return true;
  }catch(error){
    if(error instanceof BlobNotFoundError)return false;
    throw error;
  }
}
async function confirmFile(id:string,resolve:(tx:Tx)=>ReturnType<typeof fileForGrant>,reconciledByUserId?:string) {
  const leaseId=randomUUID();
  // Both resolvers lock the same grant. Admit at most one bounded metadata slot
  // per grant; the monotonic generation prevents a stale probe from adopting a new slot.
  const probe=await prisma.$transaction(async tx=>{
    const current=await resolve(tx);
    if(current.receivedAt)return {kind:"received" as const};
    if(current.rejectedAt)return {kind:"rejected" as const};
    if(current.verificationAttempts>=3 || (current.verificationLeaseExpiresAt && current.verificationLeaseExpiresAt>new Date()))
      throw Error("Verification unavailable");
    const [state]=await tx.$queryRaw<{metadataProbeCount:number;metadataProbeUntil:Date|null}[]>`
      SELECT "metadataProbeCount","metadataProbeUntil" FROM "FrenchWardDropGrant" WHERE id=${current.grantId}`;
    if(!state || state.metadataProbeCount>=maxMetadataProbes)throw Error("Recovery limit reached");
    const now=Date.now();
    if(state.metadataProbeUntil && state.metadataProbeUntil.getTime()>now)
      return {kind:"wait" as const,retryAfterMs:state.metadataProbeUntil.getTime()-now};
    await checkVerificationBudget(tx,current);
    const admittedAt=Date.now(),until=new Date(admittedAt+metadataProbeSlotMs);
    const [slot]=await tx.$queryRaw<{metadataProbeCount:number}[]>`
      UPDATE "FrenchWardDropGrant" SET "metadataProbeCount"="metadataProbeCount"+1,"metadataProbeUntil"=(${until.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      WHERE id=${current.grantId} RETURNING "metadataProbeCount"`;
    return {kind:"probe" as const,key:current.storageKey,grantId:current.grantId,
      generation:slot.metadataProbeCount,deadlineAt:admittedAt+metadataProbeDeadlineMs};
  });
  if(probe.kind==="received")return {id,received:true};
  if(probe.kind==="rejected")return {id,received:false,rejected:true};
  if(probe.kind==="wait")return {id,received:false,retryAfterMs:probe.retryAfterMs};
  // No payload is downloaded and no full-file attempt is charged for absent objects.
  // Errors other than the provider's explicit not-found are retryable failures.
  const present=await probeDropBlob(probe.key,probe.deadlineAt,objectPresent);
  const admitted=await prisma.$transaction(async tx=>{
    const current=await resolve(tx);
    if(current.receivedAt)return {kind:"received" as const};
    if(current.rejectedAt)return {kind:"rejected" as const};
    const [state]=await tx.$queryRaw<{metadataProbeCount:number;metadataProbeUntil:Date|null}[]>`
      SELECT "metadataProbeCount","metadataProbeUntil" FROM "FrenchWardDropGrant" WHERE id=${current.grantId}`;
    if(current.grantId!==probe.grantId || current.storageKey!==probe.key || !state ||
       state.metadataProbeCount!==probe.generation || !state.metadataProbeUntil ||
       state.metadataProbeUntil<=new Date())throw Error("Recovery slot expired");
    if(!present)return {kind:"missing" as const};
    await checkVerificationBudget(tx,current);
    const now=new Date();
    const file=await tx.frenchWardDropFile.update({where:{id},data:{
      verificationAttempts:{increment:1},verificationLeaseId:leaseId,
      verificationLeaseExpiresAt:new Date(now.getTime()+360000)}});
    return {kind:"verify" as const,file};
  });
  if(admitted.kind==="received")return {id,received:true};
  if(admitted.kind==="rejected")return {id,received:false,rejected:true};
  if(admitted.kind==="missing")return {id,received:false,uploadRequired:true};
  const file=admitted.file;
  try {
    if(!file.verificationLeaseExpiresAt)throw new VerificationDeadline();
    const deadlineAt=Math.min(Date.now()+verificationDeadlineMs,file.verificationLeaseExpiresAt.getTime()-verificationLeaseMarginMs);
    const {sha256,etag}=await verifyDropBlob(file,deadlineAt,get);
    return await prisma.$transaction(async tx=>{
      const current=await resolve(tx);
      if(Date.now()>=deadlineAt)throw new VerificationDeadline();
      if(current.verificationLeaseId!==leaseId || !current.verificationLeaseExpiresAt || current.verificationLeaseExpiresAt<=new Date() || current.receivedAt || current.rejectedAt)throw Error("Verification ownership expired");
      await tx.frenchWardDropFile.update({where:{id},data:{receivedAt:new Date(),sha256,etag,reconciledByUserId,verificationLeaseId:null,verificationLeaseExpiresAt:null}});
      return {id,received:true};
    });
  } catch(error){
    // A timed-out read has been aborted; retain its lease through the original expiry
    // rather than immediately overlap it with a replacement if transport teardown stalls.
    if(error instanceof VerificationDeadline)throw error;
    const terminal=error instanceof VerificationRejected;
    // Conditional ownership prevents a stale worker from clearing a replacement lease.
    const changed=await prisma.frenchWardDropFile.updateMany({where:{id,verificationLeaseId:leaseId,verificationLeaseExpiresAt:{gt:new Date()},receivedAt:null,rejectedAt:null},data:{verificationLeaseId:null,verificationLeaseExpiresAt:null,...(terminal?{rejectedAt:new Date()}:{})}});
    if(terminal && changed.count===1)return {id,received:false,rejected:true};
    throw error;
  }
}
