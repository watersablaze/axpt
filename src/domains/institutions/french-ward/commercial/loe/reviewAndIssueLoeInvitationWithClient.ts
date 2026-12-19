import { parseManifestoBinding, verifiedManifestoManuscript, type ManifestoBinding } from "./manifestoReception";
import { sealLoeDraft } from "./loeCorrespondenceCustody";
import type { InvitationDraft } from "./loeCorrespondence";
import { FW_DIRECT_LOE_REFERENCE_PREFIX, directLoeEventKey, resolveFrenchWardDirectLoeScope, directLoeMemberScope } from "./resolveFrenchWardDirectLoeScope";
import { createHash, randomUUID } from "node:crypto";
import { deriveLoeInvitationCredential } from "./loeInvitationCredential";
import { parseReviewIntent } from "./loeApplicationContract";
import { buildLoeDeclarationSnapshot } from "./loeDeclarationSnapshot";
import { assertLoeRuntimeEnabled, acquireLoeRowLocksInTransaction, runLoeOwnedTransaction } from "./loeRuntimeBoundary";
/** Resolve the issuance inputs from the nomination and the authenticated officer. */
export async function reviewAndIssueLoeInvitationWithClient(params: {
  client: PrismaClient;
  raw: unknown;
  correspondence?: InvitationDraft;
  manifestoRequired?: boolean;
  userId: string;
  sessionId: string;
}): Promise<{
  reference: string; credential: string; invitationId: string; nominationId: string; recipientEmail: string; manifestoPathway: boolean;
}> {
  assertLoeRuntimeEnabled();
  const { client, userId, sessionId } = params;
  const intent = parseReviewIntent(params.raw);
  if (intent.decision !== "APPROVE_AND_ISSUE") throw new Error("LOE_DECISION_UNAVAILABLE");

  const bindingReference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE ?? "";
  const lifetime = Number(process.env.FW_LOE_INVITATION_TTL_SECONDS);
  if (!bindingReference || !Number.isSafeInteger(lifetime) || lifetime <= 0) {
    throw new Error("LOE_ISSUANCE_CONFIGURATION_UNQUALIFIED");
  }
  const now = new Date();
  const officer = await client.frenchWardGoverningOfficer.findFirst({
    where: { userId, reference: "FW-GOV-002", status: "ACTIVE", recognizedAt: { lte: now }, endedAt: null },
    select: { id: true, reference: true },
  });
  const officerId = officer?.id ?? "";
  const governingReference = officer?.reference ?? "";
  if (!officerId || governingReference !== "FW-GOV-002") {
    throw new Error("LOE_ISSUANCE_DENIED");
  }
  const nomination = await client.frenchWardLoeNomination.findFirst({
    where: { id: intent.nominationId, ...issuanceNominationScope(bindingReference, now) },
    select: {
      id: true, reference: true, state: true, recipientEmail: true, recipientName: true, recipientPosition: true,
      purpose: true, member: { select: { institutionParty: { select: { displayName: true } } } },
    },
  });
  if (!nomination) throw new Error("LOE_ISSUANCE_LINEAGE_MISMATCH");
  const recipients = await client.user.findMany({
    where: { email: { equals: nomination.recipientEmail, mode: "insensitive" } },
    select: { id: true, email: true }, take: 2,
  });
  if (recipients.length !== 1 || recipients[0].email !== nomination.recipientEmail) {
    throw new Error("LOE_CANONICAL_RECIPIENT_MISMATCH");
  }
  const direct = nomination.reference.startsWith(FW_DIRECT_LOE_REFERENCE_PREFIX);
  const access: LoeAccessMappingInput = {
    requestId: randomUUID(), grantId: randomUUID(), recipientUserId: recipients[0].id,
    recipientEmail: nomination.recipientEmail, nominationEmail: nomination.recipientEmail,
    recipientName: nomination.recipientName, recipientPosition: nomination.recipientPosition,
    institutionalAffiliation: nomination.member.institutionParty.displayName,
    purpose: nomination.purpose, issuerUserId: userId,
    decisionReason: direct ? "French-Ward governing approval of its direct LOE origination" : "French-Ward governing approval of the LOE nomination",
    now, expiresAt: new Date(now.getTime() + lifetime * 1000),
  };
  const invitationId = randomUUID();
  const credential = deriveLoeInvitationCredential(invitationId);
  const manifesto = params.manifestoRequired ? parseManifestoBinding({
    reference: process.env.ECN_MANIFESTO_REFERENCE, edition: 1,
    versionId: process.env.ECN_MANIFESTO_VERSION_ID, digest: process.env.ECN_MANIFESTO_PUBLICATION_DIGEST,
  }) : undefined;
  const declarationSnapshot = { ...buildLoeDeclarationSnapshot(direct ? undefined : "the Komaas–French-Ward partnership"),
    ...(manifesto ? { manifesto } : {}),
  };
  const { digest } = require("./loeDigest.cjs") as { digest(value: unknown): string };
  const receipt = await ownLoeIssuance(client, {
    nominationId: nomination.id, issuerUserId: userId, governingReference,
    state: nomination.state, existingInvitationCount: 0,
  }, access, {
    manifesto,
    sealedCorrespondence: params.correspondence ? sealLoeDraft(params.correspondence, invitationId) : undefined,
    invitationId, reference: "LOE-" + invitationId, governingOfficerId: officerId,
    credentialHash: createHash("sha256").update(credential).digest("hex"),
    declarationSnapshot: { ...declarationSnapshot, paragraphs: [...declarationSnapshot.paragraphs] },
    declarationDigest: digest(declarationSnapshot), eventKey: "LOE_ISSUED:" + invitationId,
  }, sessionId, bindingReference, nomination.reference);
  return {
    ...receipt, credential, invitationId, nominationId: nomination.id,
    recipientEmail: access.recipientEmail, manifestoPathway: Boolean(manifesto),
  };
}

function issuanceNominationScope(bindingReference: string, now: Date): Prisma.FrenchWardLoeNominationWhereInput {
  const effective = { state: "ACTIVE" as const, effectiveAt: { lte: now }, revokedAt: null };
  return {
    state: { in: ["NOMINATED", "UNDER_REVIEW"] },
    member: { is: {
      ...effective,
      binding: { is: {
        ...effective, reference: bindingReference,
        instrument: { is: { reference: "KG-FWI-PA-2026-001", kind: "COOPERATION_FRAMEWORK",
          status: { in: ["EXECUTED", "ACTIVE"] } } },
      } },
    } },
  };
}

/** Offline issuance order, not a grant writer. No delivery before commit. */
export function planLoeIssueOrder(input: Readonly<{nominationId:string;issuerUserId:string;governingReference:string;state:string;existingInvitationCount:number}>) {
  if(!input.nominationId.trim()||!input.issuerUserId.trim()||input.governingReference!=="FW-GOV-002"||!["NOMINATED","UNDER_REVIEW"].includes(input.state)||input.existingInvitationCount!==0) throw new Error("ISSUANCE_PRECONDITION");
  return ["NOMINATION_APPROVAL_CAS","CANONICAL_ACCESS_REQUEST","CANONICAL_ACCESS_APPROVAL_AND_GRANT","INVITATION_INSERT","INVITATION_ISSUE_CAS","LOE_ISSUANCE_EVENT"] as const;
}

/** Offline orchestration only. Provisioning must belong to the canonical access
 * domain; the port cannot be bound to live delegates under current authority. */
type IssueInput = Parameters<typeof planLoeIssueOrder>[0];
type IssueStep = ReturnType<typeof planLoeIssueOrder>[number];
export interface OfflineIssueTransaction {
  qualifyAndLock(): Promise<Readonly<{input:IssueInput; approvalAllowed:boolean; issuanceAllowed:boolean}>>;
  apply(step:IssueStep):Promise<number>;
}
export interface OfflineIssuePort {
  transaction<T>(run:(tx:OfflineIssueTransaction)=>Promise<T>):Promise<T>;
}
export async function rehearseLoeIssue(port:OfflineIssuePort):Promise<Readonly<{nominationId:string; outcome:"SYNTHETIC_ISSUE"}>> {
  return port.transaction(async tx=>{
    const q=await tx.qualifyAndLock();
    if(!q.approvalAllowed || !q.issuanceAllowed) throw new Error("ISSUANCE_DENIED");
    for(const step of planLoeIssueOrder(q.input)) {
      if(await tx.apply(step)!==1) throw new Error("ISSUANCE_WRITE_CONFLICT:"+step);
    }
    return {nominationId:q.input.nominationId,outcome:"SYNTHETIC_ISSUE"};
  });
}


import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import type { LoeAccessMappingInput } from "../../../../institutional-access/manageInstitutionalAccessWithClient";

/** All values must be resolved server-side inside the future locked transaction.
 * Declaration snapshot/digest and credential hash must come from canonical producers.
 * This function neither establishes authority nor persists data. */
export function mapLoeIssuance(input: IssueInput, access: LoeAccessMappingInput, detail: Readonly<{
  sealedCorrespondence?: ReturnType<typeof sealLoeDraft>;
  manifesto?: ManifestoBinding;
  invitationId:string; reference:string; governingOfficerId:string; credentialHash:string;
  declarationSnapshot:Prisma.InputJsonObject; declarationDigest:string; eventKey:string;
}>) {
  planLoeIssueOrder(input);
  if (access.issuerUserId !== input.issuerUserId || access.recipientEmail !== access.nominationEmail) throw new Error("ISSUANCE_LINEAGE_MISMATCH");
  if ([detail.invitationId,detail.reference,detail.governingOfficerId,detail.eventKey].some(v=>typeof v!=="string"||!v.trim()||v!==v.trim())) throw new Error("ISSUANCE_IDENTITY_INVALID");
  if (!/^[a-f0-9]{64}$/.test(detail.credentialHash)||!/^[a-f0-9]{64}$/.test(detail.declarationDigest)||detail.declarationSnapshot.version!=="FW-LOE-ETHICAL-2026-V2") throw new Error("ISSUANCE_DIGEST_INVALID");
  if (!Number.isFinite(access.now.getTime())||!Number.isFinite(access.expiresAt.getTime())||access.expiresAt<=access.now) throw new Error("LOE_EXPIRY_INVALID");
  const approvalWhere = {id:input.nominationId,state:input.state as "NOMINATED"|"UNDER_REVIEW",recipientEmail:access.nominationEmail} satisfies Prisma.FrenchWardLoeNominationWhereInput;
  const approvalData = {state:"AUTHORIZED",reviewedByUserId:input.issuerUserId,reviewedAt:access.now} satisfies Prisma.FrenchWardLoeNominationUncheckedUpdateManyInput;
  const invitation = {id:detail.invitationId,reference:detail.reference,nominationId:input.nominationId,requestId:access.requestId,grantId:access.grantId,
    recipientUserId:access.recipientUserId,recipientEmail:access.recipientEmail,issuedByUserId:input.issuerUserId,governingOfficerId:detail.governingOfficerId,
    credentialHash:detail.credentialHash,declarationVersion:"FW-LOE-ETHICAL-2026-V2",declarationSnapshot:detail.declarationSnapshot,declarationDigest:detail.declarationDigest,
    status:"PREPARED",issuedAt:null,expiresAt:access.expiresAt,createdAt:access.now} satisfies Prisma.FrenchWardLoeInvitationUncheckedCreateInput;
  const issueWhere = {id:detail.invitationId,nominationId:input.nominationId,requestId:access.requestId,grantId:access.grantId,status:"PREPARED",issuedAt:null,revokedAt:null,consumedAt:null,expiresAt:{gt:access.now}} satisfies Prisma.FrenchWardLoeInvitationWhereInput;
  const issueData = {status:"ISSUED",issuedAt:access.now} satisfies Prisma.FrenchWardLoeInvitationUncheckedUpdateManyInput;
  const event = {invitationId:detail.invitationId,nominationId:input.nominationId,actorUserId:input.issuerUserId,kind:"ISSUED",eventKey:detail.eventKey,metadata:{requestId:access.requestId,grantId:access.grantId,...(detail.manifesto ? {manifesto:detail.manifesto} : {}),...(detail.sealedCorrespondence ? {sealedCorrespondence:detail.sealedCorrespondence} : {})},occurredAt:access.now} satisfies Prisma.FrenchWardLoeEventUncheckedCreateInput;
  return {approvalWhere,approvalData,invitation,issueWhere,issueData,event};
}


/** Prepared delegate sequence only. Deliberately private and gated; no live caller.
 * Transaction ownership, authority, canonical evidence, locks and rollback must be
 * qualified before any future connection. No external delivery here. */
async function writeLoeIssuanceInTransaction(
  tx: Prisma.TransactionClient,
  input: IssueInput,
  access: LoeAccessMappingInput,
  detail: Parameters<typeof mapLoeIssuance>[2],
): Promise<void> {
  assertLoeRuntimeEnabled();
  const p = mapLoeIssuance(input, access, detail);
  const approved = await tx.frenchWardLoeNomination.updateMany({where:p.approvalWhere,data:p.approvalData});
  if (approved.count !== 1) throw new Error("LOE_NOMINATION_APPROVAL_CONFLICT");
  const { writeLoeAccessProvisioningInTransaction } = await import("../../../../institutional-access/manageInstitutionalAccessWithClient");
  await writeLoeAccessProvisioningInTransaction(tx,access);
  await tx.frenchWardLoeInvitation.create({data:p.invitation});
  const issued = await tx.frenchWardLoeInvitation.updateMany({where:p.issueWhere,data:p.issueData});
  if (issued.count !== 1) throw new Error("LOE_INVITATION_ISSUE_CONFLICT");
  await tx.frenchWardLoeEvent.create({data:p.event});
}

import { resolveLoeActorAuthorityWithClient } from "./resolveLoeActorAuthorityWithClient";
/** Private source binding. Inputs are candidate internal mappings, never HTTP fields.
 * The exact session, entitlement, recipient provisioning and relationship revalidation
 * producer is still missing. The canonical resolver must deny until qualified. */
async function ownLoeIssuance(client:PrismaClient, input:IssueInput, access:LoeAccessMappingInput, detail:Parameters<typeof mapLoeIssuance>[2], sessionId:string, bindingReference:string, nominationReference:string) {
  assertLoeRuntimeEnabled();
  return await runLoeOwnedTransaction(client,async tx=>{
    const sendAuthorityId = process.env.FW_LOE_SEND_AUTHORITY_ID ?? "";
    if (!sendAuthorityId) throw new Error("LOE_ACTION_ENTITLEMENT_UNQUALIFIED");
    const direct = nominationReference.startsWith(FW_DIRECT_LOE_REFERENCE_PREFIX);
    const authorityId = direct ? process.env.FW_LOE_ORIGINATE_AUTHORITY_ID : undefined;
    if (direct && !authorityId) throw new Error("LOE_ORIGINATION_LINEAGE_UNQUALIFIED");
    await acquireLoeRowLocksInTransaction(tx,[...(authorityId ? [{table:"InstrumentAuthority" as const,id:authorityId}] : []),{table:"InstrumentAuthority",id:sendAuthorityId},{table:"User",id:input.issuerUserId},{table:"User",id:access.recipientUserId},{table:"Session",id:sessionId},{table:"FrenchWardGoverningOfficer",id:detail.governingOfficerId},{table:"FrenchWardLoeNomination",id:input.nominationId}]);
    const now=new Date();
    const session = await tx.session.findFirst({
      where: { id: sessionId, userId: input.issuerUserId, status: "active",
        invalidatedAt: null, endedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    const officer = await tx.frenchWardGoverningOfficer.findFirst({
      where: { id: detail.governingOfficerId, userId: input.issuerUserId, reference: "FW-GOV-002",
        status: "ACTIVE", recognizedAt: { lte: now }, endedAt: null },
      select: { id: true },
    });
    if (!session || !officer) throw new Error("LOE_ISSUANCE_DENIED");
    const recipient = await tx.user.findUnique({
      where: { id: access.recipientUserId }, select: { email: true },
    });
    if (recipient?.email !== access.recipientEmail) throw new Error("LOE_CANONICAL_RECIPIENT_MISMATCH");
    const nomination = await tx.frenchWardLoeNomination.findFirst({
      where: { id: input.nominationId, ...issuanceNominationScope(bindingReference, now) },
      include: { member: { select: { institutionParty: { select: { displayName: true } } } } },
    });
    if (nomination?.member.institutionParty.displayName !== access.institutionalAffiliation) {
      throw new Error("LOE_ISSUANCE_LINEAGE_MISMATCH");
    }
    const count=await tx.frenchWardLoeInvitation.count({where:{nominationId:input.nominationId}});
    if(!nomination||nomination.recipientEmail!==access.recipientEmail||nomination.recipientEmail!==access.nominationEmail||nomination.recipientName!==access.recipientName||nomination.recipientPosition!==access.recipientPosition||nomination.purpose!==access.purpose) throw new Error("LOE_ISSUANCE_LINEAGE_MISMATCH");
    if (nomination.reference !== nominationReference) throw new Error("LOE_ISSUANCE_LINEAGE_MISMATCH");
    if (direct) {
      const scope = await resolveFrenchWardDirectLoeScope(tx, input.issuerUserId, now);
      const event = await tx.frenchWardLoeEvent.findUnique({
        where: { eventKey: directLoeEventKey(nomination.id) },
        select: { nominationId: true, actorUserId: true, kind: true, metadata: true },
      });
      const recorded = event?.metadata;
      if (!scope || scope.nominationAuthorityId !== authorityId || nomination.nominatorUserId !== input.issuerUserId ||
          event?.nominationId !== nomination.id || event.actorUserId !== input.issuerUserId || event.kind !== "NOMINATED" ||
          !recorded || typeof recorded !== "object" || Array.isArray(recorded) ||
          recorded.channel !== "FRENCH_WARD" || recorded.memberId !== nomination.memberId ||
          recorded.authorityId !== authorityId || recorded.recipientUserId !== access.recipientUserId ||
          !await tx.institutionalCoordinationMember.findFirst({
            where: { id: nomination.memberId, ...directLoeMemberScope(scope, now) }, select: { id: true },
          })) throw new Error("LOE_ORIGINATION_LINEAGE_UNQUALIFIED");
    }
    const current={...input,state:nomination.state,existingInvitationCount:count};
    planLoeIssueOrder(current);
    await resolveLoeActorAuthorityWithClient({client:tx,action:"REVIEW_LOE_NOMINATION",userId:input.issuerUserId,sessionId,nominationId:nomination.id,now});
    await resolveLoeActorAuthorityWithClient({client:tx,action:"ISSUE_LOE_INVITATION",userId:input.issuerUserId,sessionId,nominationId:nomination.id,now});
    // Verify the candidate declaration against the existing canonical hash. The
    // trusted partnership-specific snapshot producer still requires qualification.
    const {digest}=require("./loeDigest.cjs") as {digest(value:unknown):string};
    if (detail.manifesto) await verifiedManifestoManuscript(tx, detail.manifesto);
    if(digest(detail.declarationSnapshot)!==detail.declarationDigest) throw new Error("LOE_DECLARATION_DIGEST_MISMATCH");
    await writeLoeIssuanceInTransaction(tx,current,{...access,now},detail);
    return {reference:detail.reference};
  });
}

import { mapLoeGrantRevocation, revokeLoeGrantInTransaction, type LoeGrantRevocationInput } from "../../../../institutional-access/consumeInstitutionalAccessWithClient";
/** Prepared terminal transition; both invitation and grant are changed in one
 * future transaction. Revocation is valid for PREPARED or ISSUED only. No
 * acceptance receipt may be created by this operation. */
export function mapLoeInvitationRevocation(input:LoeGrantRevocationInput & Readonly<{nominationId:string;status:string;issuedAt:Date|null}>) {
  mapLoeGrantRevocation(input);
  if(typeof input.nominationId!=="string"||!input.nominationId||input.nominationId.trim()!==input.nominationId||!(["PREPARED","ISSUED"].includes(input.status))||
    (input.status==="PREPARED"?input.issuedAt!==null:!(input.issuedAt instanceof Date)||!Number.isFinite(input.issuedAt.getTime())||input.issuedAt>input.now)) throw new Error("LOE_INVITATION_REVOCATION_PRECONDITION");
  const where={id:input.invitationId,nominationId:input.nominationId,requestId:input.requestId,grantId:input.grantId,recipientUserId:input.recipientUserId,recipientEmail:input.email,status:input.status as "PREPARED"|"ISSUED",issuedAt:input.issuedAt,revokedAt:null,consumedAt:null} satisfies Prisma.FrenchWardLoeInvitationWhereInput;
  const data={status:"REVOKED",revokedAt:input.now} satisfies Prisma.FrenchWardLoeInvitationUncheckedUpdateManyInput;
  const event={nominationId:input.nominationId,invitationId:input.invitationId,actorUserId:input.actorUserId,kind:"REVOKED",eventKey:"LOE_REVOKED:"+input.invitationId,metadata:{requestId:input.requestId,grantId:input.grantId,reason:input.reason},occurredAt:input.now} satisfies Prisma.FrenchWardLoeEventUncheckedCreateInput;
  return {where,data,event};
}
/** Revoke the exact invitation and its canonical grant in one transaction. */
export async function revokeLoeInvitationWithClient({ client, userId, sessionId, reference }: {
  client: PrismaClient;
  userId: string;
  sessionId: string;
  reference: string;
}) {
  assertLoeRuntimeEnabled();
  const bindingReference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE;
  const sendAuthorityId = process.env.FW_LOE_SEND_AUTHORITY_ID;
  if (!bindingReference || !sendAuthorityId || !/^LOE-[a-f0-9-]{36}$/i.test(reference)) {
    throw new Error("LOE_REVOCATION_LINEAGE_MISMATCH");
  }
  const invitationScope = {
    reference,
    nomination: { is: { member: { is: { binding: { is: {
      reference: bindingReference, instrument: { is: { reference: "KG-FWI-PA-2026-001" } },
    } } } } } },
  } satisfies Prisma.FrenchWardLoeInvitationWhereInput;
  const initial = await client.frenchWardLoeInvitation.findFirst({
    where: invitationScope,
    select: { id: true, nominationId: true, requestId: true, grantId: true, recipientUserId: true, recipientEmail: true },
  });
  const officer = await client.frenchWardGoverningOfficer.findFirst({
    where: { userId, reference: "FW-GOV-002" }, select: { id: true },
  });
  if (!initial || !officer) throw new Error("LOE_REVOCATION_LINEAGE_MISMATCH");
  const input = {
    invitationId: initial.id, nominationId: initial.nominationId, requestId: initial.requestId,
    grantId: initial.grantId, recipientUserId: initial.recipientUserId, email: initial.recipientEmail,
    actorUserId: userId, reason: "French-Ward governing revocation",
  };
  return runLoeOwnedTransaction(client, async tx => {
    await acquireLoeRowLocksInTransaction(tx, [
      { table: "User", id: userId }, { table: "User", id: input.recipientUserId },
      { table: "Session", id: sessionId }, { table: "InstrumentAuthority", id: sendAuthorityId },
      { table: "FrenchWardGoverningOfficer", id: officer.id },
      { table: "FrenchWardLoeNomination", id: input.nominationId },
      { table: "FrenchWardLoeInvitation", id: input.invitationId },
      { table: "InstitutionalAccessRequest", id: input.requestId },
      { table: "InstitutionalAccessGrant", id: input.grantId },
    ]);
    const now = new Date();
    const session = await tx.session.findFirst({
      where: { id: sessionId, userId, status: "active", startedAt: { lte: now },
        endedAt: null, invalidatedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (!session) throw new Error("LOE_REVOCATION_SESSION_UNQUALIFIED");
    const invitation = await tx.frenchWardLoeInvitation.findFirst({
      where: { ...invitationScope, id: input.invitationId },
    });
    if(!invitation||invitation.nominationId!==input.nominationId||invitation.requestId!==input.requestId||invitation.grantId!==input.grantId||invitation.recipientUserId!==input.recipientUserId||invitation.recipientEmail!==input.email||invitation.revokedAt!==null||invitation.consumedAt!==null||await tx.frenchWardLoeSubmission.count({where:{invitationId:input.invitationId}})!==0) throw new Error("LOE_REVOCATION_LINEAGE_MISMATCH");
    const current={...input,status:invitation.status,issuedAt:invitation.issuedAt,now};
    const p=mapLoeInvitationRevocation(current);
    await resolveLoeActorAuthorityWithClient({client:tx,action:"REVOKE_LOE_INVITATION",userId:input.actorUserId,sessionId,invitationId:input.invitationId,now});
    const changed=await tx.frenchWardLoeInvitation.updateMany({where:p.where,data:p.data});
    if(changed.count!==1) throw new Error("LOE_INVITATION_REVOCATION_CONFLICT");
    await revokeLoeGrantInTransaction(tx,current);
    await tx.frenchWardLoeEvent.create({data:p.event});
    return {reference:invitation.reference,revokedAt:now};
  });
}
