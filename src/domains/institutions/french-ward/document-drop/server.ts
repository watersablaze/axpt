import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { get } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import type { Prisma } from "@axpt/source-authority-join";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { getSessionFromCookie } from "@/lib/auth/session";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { credentialPattern, grantLifetimeMs, uploadLifetimeMs, maxGrantFiles, maxGrantBytes, maxFileBytes, hasSignature, parseFile, dropEnabled } from "./contract";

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
    return {id:item.id,storageKey,token,mediaType:item.mediaType,received:false};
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
async function confirmFile(id:string,resolve:(tx:Tx)=>ReturnType<typeof fileForGrant>,reconciledByUserId?:string) {
  const file = await prisma.$transaction(resolve);
  if (file.receivedAt) return {id:file.id,received:true};
  const blob = await get(file.storageKey,{access:"private",useCache:false});
  if (!blob || blob.statusCode!==200) throw Error("Upload not received");
  if (blob.blob.size !== file.byteLength || blob.blob.contentType !== file.mediaType || file.byteLength > maxFileBytes) {
    await blob.stream.cancel(); throw Error("File metadata mismatch");
  }
  const digest = createHash("sha256"), reader = blob.stream.getReader();
  let size=0; const prefix = new Uint8Array(16);
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (size+value.byteLength>file.byteLength) throw Error("Size mismatch");
      if(size<16) prefix.set(value.subarray(0,16-size),size);
      size+=value.byteLength; digest.update(value);
    }
  } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
  if (size!==file.byteLength || !hasSignature(file.mediaType,prefix)) throw Error("File format or size mismatch");
  const sha256=digest.digest("hex");
  return prisma.$transaction(async tx=>{
    const current=await resolve(tx);
    if (current.receivedAt) {
      if (current.sha256!==sha256 || current.etag!==blob.blob.etag) throw Error("Conflicting file");
    } else {
      await tx.frenchWardDropFile.update({where:{id},data:{receivedAt:new Date(),sha256,etag:blob.blob.etag,reconciledByUserId}});
    }
    return {id,received:true};
  });
}
