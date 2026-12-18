import { randomUUID } from "node:crypto";
import { validateLoeParticulars } from "./validateLoeParticulars";
import { assertLoeRuntimeEnabled, acquireLoeRowLocksInTransaction, runLoeOwnedTransaction } from "./loeRuntimeBoundary";
type SubmitInput = {
  client: PrismaClient;
  sessionId: string;
  reference: string;
  credentialHash: string;
  recipientUserId: string;
  email: string;
  rawParticulars: unknown;
};

export async function submitLoeExpressionWithClient(input: SubmitInput) {
  assertLoeRuntimeEnabled();
  const validated = validateLoeParticulars(input.rawParticulars);
  const { normalizeValidated } = require("./loeDigest.cjs") as {
    normalizeValidated(value: unknown): Prisma.InputJsonObject;
  };
  if (validated.ok !== true) throw new Error("LOE_PARTICULARS_INVALID");
  const accepted = validated as Extract<ReturnType<typeof validateLoeParticulars>, { ok: true }>;
  const particulars = normalizeValidated(accepted.particulars);
  if (particulars.email !== input.email) throw new Error("LOE_PARTICULARS_MISMATCH");

  const discovered: {
    entrance: Awaited<ReturnType<typeof resolveLoeRecipientEntranceWithClient>>;
    lineage: AcceptanceLineage;
  } = await input.client.$transaction(async (tx: Prisma.TransactionClient) => {
    const entrance = await resolveLoeRecipientEntranceWithClient({ ...input, client: tx });
    const lineage = await tx.frenchWardLoeNomination.findUnique({
      where: { id: entrance.nominationId },
      select: acceptanceLineageSelect,
    });
    if (!lineage) throw new Error("LOE_ACCEPTANCE_LINEAGE_MISMATCH");
    return { entrance, lineage };
  });
  return ownLoeAcceptance(input, discovered.entrance, discovered.lineage, particulars);
}

/** Offline ordered persistence contract. Not an authentication or persistence API.
 * The caller must supply already validated, server-derived values.
 * A separate authorized adapter must lock and revalidate all lineage in one transaction.
 */
export type AcceptanceIdentity = Readonly<{
  submissionId:string; reference:string; accessEventId:string;
  nominationId:string; invitationId:string; requestId:string; grantId:string;
  recipientUserId:string; submissionDigest:string; declarationDigest:string; now:number;
}>;
export function planLoeAcceptanceOrder(e: AcceptanceIdentity) {
  const keys = [e.submissionId,e.reference,e.accessEventId,e.nominationId,e.invitationId,e.requestId,e.grantId,e.recipientUserId];
  if(keys.some(k=>typeof k!=="string"||!k.trim()) ||
    !Number.isSafeInteger(e.now)||e.now<0 ||
    !/^[a-f0-9]{64}$/.test(e.submissionDigest)||!/^[a-f0-9]{64}$/.test(e.declarationDigest)) throw new Error("INVALID_ACCEPTANCE_LINEAGE");
  return [
    {kind:"ACCESS_EVENT",id:e.accessEventId,requestId:e.requestId,grantId:e.grantId,actorUserId:e.recipientUserId,type:"INTAKE_SUBMITTED",metadata:{action:"SUBMIT_INTAKE",resourceReference:"french-ward:loe-intake:v1",resourceVersion:1,intakeKind:"FW_LOE",intakeId:e.submissionId,intakeReference:e.reference}},
    {kind:"SUBMISSION",id:e.submissionId,reference:e.reference,accessEventId:e.accessEventId,nominationId:e.nominationId,invitationId:e.invitationId,requestId:e.requestId,grantId:e.grantId,recipientUserId:e.recipientUserId,submissionDigest:e.submissionDigest,declarationDigest:e.declarationDigest},
    {kind:"INVITATION_CAS",id:e.invitationId,expectedStatus:"ISSUED",status:"CONSUMED",consumedAt:e.now},
    {kind:"GRANT_TOUCH",id:e.grantId,at:e.now},
    {kind:"LOE_EVENT",nominationId:e.nominationId,invitationId:e.invitationId,actorUserId:e.recipientUserId,eventKey:"LOE_ACCEPTED:"+e.submissionId}
  ] as const;
}

/** Offline transaction adapter contract. No production client binding or route caller.
 * The transaction provider must implement atomic rollback and serialized eligibility.
 * Evidence is server-derived by the port; never construct it from HTTP fields.
 */
export type OfflineAcceptanceStanding = Readonly<{
  identity: AcceptanceIdentity;
  eligible: boolean;
  status: "ISSUED" | "CONSUMED";
  existing: AcceptanceIdentity | null;
}>;
type AcceptanceStep = ReturnType<typeof planLoeAcceptanceOrder>[number];
export interface OfflineAcceptanceTransaction {
  qualifyAndLock(): Promise<OfflineAcceptanceStanding>;
  apply(step: AcceptanceStep): Promise<number>;
}
export interface OfflineAcceptancePort {
  transaction<T>(run: (tx: OfflineAcceptanceTransaction) => Promise<T>): Promise<T>;
}
export type OfflineReceipt = Readonly<{reference:string; submittedAt:number; replay:boolean}>;
export async function rehearseLoeAcceptance(port: OfflineAcceptancePort): Promise<OfflineReceipt> {
  // Offline only: this function accepts synthetic adapters, not Prisma delegates.
  return port.transaction(async tx => {
    const standing = await tx.qualifyAndLock();
    if (!standing.eligible) throw new Error("ACCEPTANCE_DENIED");
    const e = standing.identity;
    const plan = planLoeAcceptanceOrder(e);
    if (standing.status === "CONSUMED") {
      const old = standing.existing;
      if (!old || old.invitationId !== e.invitationId || old.nominationId !== e.nominationId ||
          old.requestId !== e.requestId || old.grantId !== e.grantId ||
          old.recipientUserId !== e.recipientUserId || old.submissionDigest !== e.submissionDigest ||
          old.declarationDigest !== e.declarationDigest) throw new Error("ACCEPTANCE_CONFLICT");
      planLoeAcceptanceOrder(old);
      return {reference:old.reference,submittedAt:old.now,replay:true};
    }
    if (standing.status !== "ISSUED" || standing.existing !== null) throw new Error("ACCEPTANCE_CONFLICT");
    for (const step of plan) {
      if (await tx.apply(step) !== 1) throw new Error("ACCEPTANCE_WRITE_CONFLICT:" + step.kind);
    }
    return {reference:e.reference,submittedAt:e.now,replay:false};
  });
}


/** Offline physical mapping. All evidence must originate from a future qualified
 * locked server-side resolver. Never expose this mapper as an HTTP DTO or writer.
 * Digest recomputation and authentication evidence production are separate gates.
 */
import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import { mapLoeAcceptanceAccess } from "../../../../institutional-access/consumeInstitutionalAccessWithClient";
export type PhysicalAcceptanceInput = Readonly<{
  identity: AcceptanceIdentity;
  email:string; invitationEmail:string; issuedAt:Date; expiresAt:Date;
  firstAccessAt:Date|null;
  authentication: Readonly<{reference:string; userId:string; email:string; method:string; verifiedAt:Date; policyVersion:string; evidence:Prisma.InputJsonObject; digest:string}>;
  declaration: Readonly<{version:string; snapshot:Prisma.InputJsonObject; digest:string}>;
  particulars: Prisma.InputJsonObject;
}>;
export function mapLoePhysicalAcceptance(input:PhysicalAcceptanceInput) {
  const e=input.identity;
  planLoeAcceptanceOrder(e);
  const now=new Date(e.now), a=input.authentication, d=input.declaration;
  const nonempty=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.trim()===v;
  const date=(v:unknown):v is Date=>v instanceof Date&&Number.isFinite(v.getTime());
  const object=(v:unknown)=>!!v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
  if(!date(now)||!date(input.issuedAt)||!date(input.expiresAt)||input.issuedAt>now||input.expiresAt<=now||
    !nonempty(input.email)||input.email!==input.invitationEmail||a.userId!==e.recipientUserId||a.email!==input.email||
    ![a.reference,a.method,a.policyVersion].every(nonempty)||!date(a.verifiedAt)||a.verifiedAt>now||
    !/^[a-f0-9]{64}$/.test(a.digest)||!object(a.evidence)||!object(d.snapshot)||!object(input.particulars)||
    d.version!=="FW-LOE-ETHICAL-2026-V2"||d.snapshot.version!==d.version||d.digest!==e.declarationDigest||input.particulars.email!==input.email||
    input.particulars.ethicalAffirmation!==true||input.particulars.accuracyAffirmation!==true||input.particulars.nonBindingAffirmation!==true) throw new Error("INVALID_PHYSICAL_ACCEPTANCE");
  const access=mapLoeAcceptanceAccess({...e,email:input.email,now,firstAccessAt:input.firstAccessAt});
  const submission={id:e.submissionId,reference:e.reference,accessEventId:e.accessEventId,nominationId:e.nominationId,invitationId:e.invitationId,requestId:e.requestId,grantId:e.grantId,recipientUserId:e.recipientUserId,authenticatedEmail:input.email,authenticationEvidenceReference:a.reference,authenticationMethod:a.method,authenticationVerifiedAt:a.verifiedAt,authenticationPolicyVersion:a.policyVersion,authenticationEvidence:a.evidence,authenticationEvidenceDigest:a.digest,particulars:input.particulars,declarationVersion:d.version,declarationSnapshot:d.snapshot,declarationDigest:d.digest,submissionDigest:e.submissionDigest,submittedAt:now} satisfies Prisma.FrenchWardLoeSubmissionUncheckedCreateInput;
  const invitation={where:{id:e.invitationId,nominationId:e.nominationId,requestId:e.requestId,grantId:e.grantId,recipientUserId:e.recipientUserId,recipientEmail:input.email,status:"ISSUED",issuedAt:input.issuedAt,expiresAt:input.expiresAt,revokedAt:null,consumedAt:null,declarationVersion:d.version,declarationDigest:d.digest} satisfies Prisma.FrenchWardLoeInvitationWhereInput,data:{status:"CONSUMED",consumedAt:now} satisfies Prisma.FrenchWardLoeInvitationUncheckedUpdateManyInput};
  const event={nominationId:e.nominationId,invitationId:e.invitationId,actorUserId:e.recipientUserId,kind:"ACCEPTED",eventKey:"LOE_ACCEPTED:"+e.submissionId,metadata:{submissionId:e.submissionId,reference:e.reference,accessEventId:e.accessEventId},occurredAt:now} satisfies Prisma.FrenchWardLoeEventUncheckedCreateInput;
  return {accessEvent:access.event,submission,invitation,grantTouch:access.grantTouch,loeEvent:event};
}

/** Offline digest verification against the existing prerequisite contract.
 * Lineage and declaration are resolved by the future locked server-side owner,
 * not accepted as request-body authority. This does not authenticate evidence.
 */
export type AcceptanceDigestContext = Readonly<{
  instrument:string; instrumentVersion:string; binding:string; member:string;
  rawParticulars:unknown; issuedDeclaration:Prisma.InputJsonObject;
}>;
export function verifyLoeAcceptanceDigests(input:PhysicalAcceptanceInput, context:AcceptanceDigestContext) {
  const { validateLoeParticulars } = require("./validateLoeParticulars") as typeof import("./validateLoeParticulars");
  const { canonical, normalizeValidated, digest } = require("./loeDigest.cjs") as {
    canonical(value:unknown):string; normalizeValidated(value:unknown):Prisma.InputJsonObject; digest(value:unknown):string;
  };
  const e=input.identity;
  planLoeAcceptanceOrder(e);
  for(const value of [context.instrument,context.instrumentVersion,context.binding,context.member]) {
    if(typeof value!=="string" || !value || value.trim()!==value) throw new Error("LOE_DIGEST_LINEAGE_INVALID");
  }
  const validated=validateLoeParticulars(context.rawParticulars);
  if(!validated.ok) throw new Error("LOE_PARTICULARS_INVALID");
  const particulars=normalizeValidated(validated.particulars);
  if(particulars.email!==input.email || canonical(particulars)!==canonical(input.particulars)) throw new Error("LOE_PARTICULARS_MISMATCH");
  if(context.issuedDeclaration.version!=="FW-LOE-ETHICAL-2026-V2" ||
    canonical(context.issuedDeclaration)!==canonical(input.declaration.snapshot) ||
    digest(context.issuedDeclaration)!==e.declarationDigest || input.declaration.digest!==e.declarationDigest) throw new Error("LOE_DECLARATION_DIGEST_MISMATCH");
  const submissionDigest=digest({domain:"FW-LOE-SUBMISSION-DIGEST-V1",resourceReference:"french-ward:loe-intake:v1",resourceVersion:1,
    instrument:context.instrument,instrumentVersion:context.instrumentVersion,binding:context.binding,member:context.member,
    nomination:e.nominationId,invitation:e.invitationId,request:e.requestId,grant:e.grantId,recipient:e.recipientUserId,
    declarationDigest:e.declarationDigest,particulars});
  if(submissionDigest!==e.submissionDigest) throw new Error("LOE_SUBMISSION_DIGEST_MISMATCH");
  return {particulars,submissionDigest,declarationDigest:e.declarationDigest};
}

import { writeLoeAccessEventInTransaction, touchLoeGrantInTransaction } from "../../../../institutional-access/consumeInstitutionalAccessWithClient";

/** Prepared delegate sequence only. Deliberately private and gated; no live caller.
 * This is not a committed receipt producer or a replay/locking implementation. */
async function writeLoeAcceptanceInTransaction(tx: Prisma.TransactionClient, input: PhysicalAcceptanceInput, context: AcceptanceDigestContext): Promise<void> {
  assertLoeRuntimeEnabled();
  verifyLoeAcceptanceDigests(input,context);
  const p = mapLoePhysicalAcceptance(input);
  const access = {...input.identity,email:input.email,now:new Date(input.identity.now),firstAccessAt:input.firstAccessAt};
  await writeLoeAccessEventInTransaction(tx,access,input.identity.invitationId,input.authentication);
  await tx.frenchWardLoeSubmission.create({data:p.submission});
  const consumed = await tx.frenchWardLoeInvitation.updateMany(p.invitation);
  if (consumed.count !== 1) throw new Error("LOE_INVITATION_CONSUMPTION_CONFLICT");
  await touchLoeGrantInTransaction(tx,access);
  await tx.frenchWardLoeEvent.create({data:p.loeEvent});
}

import { mapLoeSessionEvidence, resolveLoeRecipientEntranceWithClient } from "./resolveLoeRecipientEntranceWithClient";
const acceptanceLineageSelect = {
  memberId: true,
  member: { select: { bindingId: true, instrumentId: true,
    binding: { select: { instrumentVersionId: true } } } },
} satisfies Prisma.FrenchWardLoeNominationSelect;
type AcceptanceLineage = Prisma.FrenchWardLoeNominationGetPayload<{ select: typeof acceptanceLineageSelect }>;

async function ownLoeAcceptance(
  input: SubmitInput,
  entrance: Awaited<ReturnType<typeof resolveLoeRecipientEntranceWithClient>>,
  lineage: AcceptanceLineage,
  particulars: Prisma.InputJsonObject,
) {
  assertLoeRuntimeEnabled();
  const { client, sessionId, recipientUserId, email } = input;
  const { invitationId, nominationId, requestId, grantId } = entrance;
  const { memberId, member: { instrumentId, bindingId, binding: { instrumentVersionId } } } = lineage;
  return runLoeOwnedTransaction(client, async tx => {
    await acquireLoeRowLocksInTransaction(tx, [
      { table: "User", id: recipientUserId }, { table: "Session", id: sessionId },
      { table: "InstitutionalInstrument", id: instrumentId },
      { table: "InstrumentVersion", id: instrumentVersionId },
      { table: "InstitutionalCoordinationBinding", id: bindingId },
      { table: "InstitutionalCoordinationMember", id: memberId },
      { table: "FrenchWardLoeNomination", id: nominationId },
      { table: "FrenchWardLoeInvitation", id: invitationId },
      { table: "InstitutionalAccessRequest", id: requestId },
      { table: "InstitutionalAccessGrant", id: grantId },
    ]);
    const now = new Date();
    const current = await tx.frenchWardLoeNomination.findUnique({
      where: { id: nominationId }, select: acceptanceLineageSelect,
    });
    if (!current || current.memberId !== memberId || current.member.bindingId !== bindingId ||
        current.member.instrumentId !== instrumentId || current.member.binding.instrumentVersionId !== instrumentVersionId) {
      throw new Error("LOE_ACCEPTANCE_LINEAGE_MISMATCH");
    }
    const qualified = await resolveLoeRecipientEntranceWithClient({
      ...input, client: tx, now, invitationId, nominationId, requestId, grantId,
    });
    if (qualified.manifesto && !qualified.reception?.acknowledged) throw Error("LOE_ACCESS_DENIED");
    const session = await tx.session.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true, startedAt: true, expiresAt: true, status: true, invalidatedAt: true, endedAt: true },
    });
    const invitation = await tx.frenchWardLoeInvitation.findUnique({
      where: { id: invitationId },
      select: { issuedAt: true, expiresAt: true, recipientEmail: true, declarationDigest: true,
        grant: { select: { firstAccessAt: true } } },
    });
    if (!session?.expiresAt || !invitation?.issuedAt) throw new Error("LOE_SESSION_EVIDENCE_INVALID");

    const submissionId = randomUUID();
    const reference = "LOE-SUB-" + submissionId;
    const accessEventId = randomUUID();
    const snapshot = { ...qualified.declaration, paragraphs: [...qualified.declaration.paragraphs] };
    const declarationDigest = invitation.declarationDigest;
    const context = {
      instrument: instrumentId, instrumentVersion: instrumentVersionId, binding: bindingId, member: memberId,
      rawParticulars: input.rawParticulars, issuedDeclaration: snapshot,
    };
    const { digest } = require("./loeDigest.cjs") as { digest(value: unknown): string };
    const submissionDigest = digest({
      domain: "FW-LOE-SUBMISSION-DIGEST-V1", resourceReference: "french-ward:loe-intake:v1", resourceVersion: 1,
      instrument: instrumentId, instrumentVersion: instrumentVersionId, binding: bindingId, member: memberId,
      nomination: nominationId, invitation: invitationId, request: requestId, grant: grantId,
      recipient: recipientUserId, declarationDigest, particulars,
    });
    const authentication = mapLoeSessionEvidence({
      userId: recipientUserId, sessionId: session.id, sessionUserId: session.userId, email,
      invitationId, requestId, grantId, accessEventId, submissionId, verifiedAt: now,
      startedAt: session.startedAt, expiresAt: session.expiresAt, status: session.status,
      invalidatedAt: session.invalidatedAt, endedAt: session.endedAt,
    });
    await writeLoeAcceptanceInTransaction(tx, {
      identity: {
        submissionId, reference, accessEventId, nominationId, invitationId, requestId, grantId,
        recipientUserId, submissionDigest, declarationDigest, now: now.getTime(),
      },
      email, invitationEmail: invitation.recipientEmail,
      issuedAt: invitation.issuedAt, expiresAt: invitation.expiresAt,
      firstAccessAt: invitation.grant.firstAccessAt,
      authentication, declaration: { version: snapshot.version, snapshot, digest: declarationDigest }, particulars,
    }, context);
    return { reference, submittedAt: now.getTime(), manifestoPathway: Boolean(qualified.manifesto), invitationId, nominationId };
  });
}
