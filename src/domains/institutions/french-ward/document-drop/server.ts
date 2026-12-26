import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { get, head, BlobNotFoundError } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { getDocumentDropPrisma } from "@/infrastructure/db/documentDropPrisma";
import type { Prisma } from "@axpt/source-authority-join";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { getSessionFromCookie } from "@/lib/auth/session";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { grantLifetimeMs, maxGrantBytes, parseFile, receptionEnabled, administrativeIntakeEnabled, type ReceptionScope } from "./contract";
import { scopedFileWhere, revokeScopedGrant, acknowledgeScopedFile } from "./reception-scope";
import { createInstitutionalGrant, parseInstitutionalInvitation } from "./institutional-reception";
import bcrypt from "bcryptjs";
import { lockOperator, recognized, getGrant, openAdministrativeContext, activeAdministrativeContext, cancelAdministrativeContext, fileForAdministrativeContext } from "./intake-context";
import { ReceptionDenied,type ReceptionOperation,type ReceptionDenial } from "./diagnostic-contract";
import { recordReceptionDiagnostic,withReceptionDiagnostics } from "./diagnostics";
import { receptionCapacityDecision } from "./capacity";
import { fileForRecipientRecovery } from "./custody-recovery";
import { reserveFileInContext } from "./reservation";
import { commitReceiptWithInspection } from "@/domains/security/document-inspection/registration";
import { verifyDropBlob, VerificationDeadline, VerificationRejected, verificationDeadlineMs, verificationLeaseMarginMs, probeDropBlob, metadataProbeDeadlineMs, metadataProbeSlotMs, maxMetadataProbes } from "./verification";

export const noStore = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
type Tx = Prisma.TransactionClient;
const observeReception=<T>(scope:ReceptionScope,operation:ReceptionOperation,work:(observe:(code:ReceptionDenial)=>void)=>Promise<T>)=>
  withReceptionDiagnostics((s,o,c)=>recordReceptionDiagnostic(getDocumentDropPrisma(),s,o,c),scope,operation,work);
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export async function operator(scope:ReceptionScope="FRENCH_WARD") {
  if (!receptionEnabled(scope)) return null;
  const [actor, session] = await Promise.all([getPrincipal(), getSessionFromCookie()]);
  return actor && session?.persistedSessionId && session.userId === actor.userId && session.persistedSessionId === actor.sessionId &&
    isAdmin(actor) && actor.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH) ? actor : null;
}
type Operator = NonNullable<Awaited<ReturnType<typeof operator>>>;
export async function revokeGrant(actor:Operator,id:string,scope:ReceptionScope="FRENCH_WARD",institutionReference?:string) {
  return getDocumentDropPrisma().$transaction(tx=>revokeScopedGrant(tx,actor,id,scope,institutionReference));
}
export async function acknowledgeFile(actor:Operator,id:string,scope:ReceptionScope="FRENCH_WARD",institutionReference?:string) {
  return getDocumentDropPrisma().$transaction(tx=>acknowledgeScopedFile(tx,actor,id,scope,institutionReference));
}
export async function checkGrant(auth: string | null) {
  return observeReception("FRENCH_WARD","check",()=>getDocumentDropPrisma().$transaction(async tx => { await getGrant(tx,auth); return true; }));
}
export async function checkInstitutionalGrant(auth:string|null) {
  return observeReception("AXPT_INSTITUTIONAL","check",()=>getDocumentDropPrisma().$transaction(async tx=>{
    const grant=await getGrant(tx,auth,"AXPT_INSTITUTIONAL");
    return {available:true,institution:{reference:grant.institutionReference,name:grant.institutionName,capacity:grant.representativeCapacity,recipientName:grant.recipientName}};
  }));
}
export async function issueInstitutionalGrant(raw:unknown,actor:Operator) {
  if(!receptionEnabled("AXPT_INSTITUTIONAL"))throw Error("Access unavailable");
  const input=parseInstitutionalInvitation(raw);
  // No password or authorization role is given to the recipient.
  const passwordHash=await bcrypt.hash(randomBytes(48).toString("hex"),12);
  return observeReception("AXPT_INSTITUTIONAL","issue",()=>getDocumentDropPrisma().$transaction(tx=>createInstitutionalGrant(tx,actor,input,passwordHash),{timeout:15000}));
}
export async function issueGrant(userId: string, actor: Operator) {
  return observeReception("FRENCH_WARD","issue",()=>getDocumentDropPrisma().$transaction(async tx => {
    await lockOperator(tx,actor);
    const who = await recognized(tx,userId);
    if (!who) throw new ReceptionDenied("INVITATION_STANDING_DENIED","No recognized French-Ward recipient");
    const decision=await receptionCapacityDecision(tx,"FRENCH_WARD",null,0,0,userId);
    if(decision!=="ALLOWED")throw new ReceptionDenied(decision,"Reception capacity unavailable");
    const secret = randomBytes(32).toString("hex");
    const now = new Date();
    const grant = await tx.frenchWardDropGrant.create({data:{
      id:randomUUID(), originKind:"RECIPIENT_INVITATION", recipientUserId:userId, recipientName:who.displayName, credentialHash:hash(secret),
      issuedByUserId:actor.userId, issuedAt:now, expiresAt:new Date(now.getTime()+grantLifetimeMs),
    }});
    return { id:grant.id, link:"https://www.axpt.io/french-ward/drop#"+secret, expiresAt:grant.expiresAt };
  }));
}
export async function reserve(auth: string | null, raw: unknown,scope:ReceptionScope="FRENCH_WARD") {
  const item = parseFile(raw);
  return observeReception(scope,"reserve",observe=>getDocumentDropPrisma().$transaction(async tx => reserveFileInContext(tx,await getGrant(tx,auth,scope),item,generateClientTokenFromReadWriteToken,observe)));
}
async function fileForGrant(tx:Tx, auth:string|null, id:string,scope:ReceptionScope="FRENCH_WARD") {
  const grant = await getGrant(tx,auth,scope);
  const file = await tx.frenchWardDropFile.findFirst({where:{id,grantId:grant.id}});
  if (!file) throw Error("File unavailable");
  return file;
}
export async function finalize(auth:string|null,id:string,scope:ReceptionScope="FRENCH_WARD") {
  return observeReception(scope,"finalize",()=>confirmFile(id,tx=>fileForGrant(tx,auth,id,scope)));
}
export async function reconcileFile(actor:Operator,id:string,scope:ReceptionScope="FRENCH_WARD",institutionReference?:string) {
  return observeReception(scope,"reconcile",()=>confirmFile(id,async tx=>{
    await lockOperator(tx,actor);
    const file=await tx.frenchWardDropFile.findFirstOrThrow({where:{...scopedFileWhere(scope,institutionReference),id}});
    const parent=await tx.frenchWardDropGrant.findUniqueOrThrow({where:{id:file.grantId}});
    if(parent.originKind==="ADMINISTRATIVE_INTAKE"){
      requireAdministrativeIntake();
      return fileForAdministrativeContext(tx,actor,parent.id,id);
    }
    return fileForRecipientRecovery(tx,actor,id,scope,institutionReference);
  },actor.userId));
}
function requireAdministrativeIntake() {
  if(!administrativeIntakeEnabled()) throw Error("Administrative intake unavailable");
}
export async function openAdminIntake(actor:Operator) {
  requireAdministrativeIntake();
  return getDocumentDropPrisma().$transaction(tx=>openAdministrativeContext(tx,actor));
}
export async function reserveAdminIntake(actor:Operator,contextId:string,raw:unknown) {
  requireAdministrativeIntake();
  const item=parseFile(raw);
  return getDocumentDropPrisma().$transaction(async tx=>reserveFileInContext(
    tx,await activeAdministrativeContext(tx,actor,contextId),item,generateClientTokenFromReadWriteToken
  ));
}
export async function finalizeAdminIntake(actor:Operator,contextId:string,id:string) {
  requireAdministrativeIntake();
  return confirmFile(id,tx=>fileForAdministrativeContext(tx,actor,contextId,id));
}
export async function cancelAdminIntake(actor:Operator,contextId:string) {
  requireAdministrativeIntake();
  return getDocumentDropPrisma().$transaction(tx=>cancelAdministrativeContext(tx,actor,contextId));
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
  const probe=await getDocumentDropPrisma().$transaction(async tx=>{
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
  const admitted=await getDocumentDropPrisma().$transaction(async tx=>{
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
    return await getDocumentDropPrisma().$transaction(async tx=>{
      const current=await resolve(tx);
      if(Date.now()>=deadlineAt)throw new VerificationDeadline();
      if(current.verificationLeaseId!==leaseId || !current.verificationLeaseExpiresAt || current.verificationLeaseExpiresAt<=new Date() || current.receivedAt || current.rejectedAt)throw Error("Verification ownership expired");
      await commitReceiptWithInspection(tx,id,()=>tx.frenchWardDropFile.update({where:{id},data:{receivedAt:new Date(),sha256,etag,reconciledByUserId,verificationLeaseId:null,verificationLeaseExpiresAt:null}}));
      return {id,received:true};
    });
  } catch(error){
    // A timed-out read has been aborted; retain its lease through the original expiry
    // rather than immediately overlap it with a replacement if transport teardown stalls.
    if(error instanceof VerificationDeadline)throw error;
    const terminal=error instanceof VerificationRejected;
    // Conditional ownership prevents a stale worker from clearing a replacement lease.
    const changed=await getDocumentDropPrisma().frenchWardDropFile.updateMany({where:{id,verificationLeaseId:leaseId,verificationLeaseExpiresAt:{gt:new Date()},receivedAt:null,rejectedAt:null},data:{verificationLeaseId:null,verificationLeaseExpiresAt:null,...(terminal?{rejectedAt:new Date()}:{})}});
    if(terminal && changed.count===1)return {id,received:false,rejected:true};
    throw error;
  }
}
