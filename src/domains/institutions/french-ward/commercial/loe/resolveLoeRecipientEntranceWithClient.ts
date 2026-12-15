import { parseManifestoBinding, readManifestoReception, loadManifestoPublication } from "./manifestoReception";
import { assertLoeRuntimeEnabled } from "./loeRuntimeBoundary";
import type { PrismaClient } from "@prisma/client";
import { FW_DIRECT_LOE_REFERENCE_PREFIX } from "./resolveFrenchWardDirectLoeScope";
import { buildLoeDeclarationSnapshot } from "./loeDeclarationSnapshot";

type RecipientEntranceClient = Pick<
  PrismaClient, "session" | "frenchWardLoeInvitation" | "frenchWardLoeEvent" | "instrumentNativePublication"
>;

type RecipientEntranceInput = {
  client: RecipientEntranceClient;
  sessionId: string;
  reference: string;
  credentialHash: string;
  recipientUserId: string;
  email: string;
  now?: Date;
  invitationId?: string;
  nominationId?: string;
  requestId?: string;
  grantId?: string;
};

export class LoeEntranceStatusError extends Error {
  constructor(readonly reason: "expired" | "revoked" | "invalid") {
    super("LOE_ACCESS_DENIED");
  }
}

/** Server-owned identity and credential proof; reused by entrance and locked submission. */
export async function resolveLoeRecipientEntranceWithClient(input: RecipientEntranceInput) {
  assertLoeRuntimeEnabled();
  const { client, sessionId, reference, credentialHash, recipientUserId, email } = input;
  const now = input.now ?? new Date();
  if (![sessionId, reference, recipientUserId, email].every(value =>
    typeof value === "string" && value.length > 0 && value === value.trim()) ||
      !/^[a-f0-9]{64}$/.test(credentialHash) || !Number.isFinite(now.getTime())) {
    throw new Error("LOE_ACCESS_DENIED");
  }
  const session = await client.session.findFirst({
    where: {
      id: sessionId, userId: recipientUserId, status: "active", startedAt: { lte: now },
      invalidatedAt: null, endedAt: null, expiresAt: { gt: now },
    },
    select: { id: true },
  });
  if (!session) throw new Error("LOE_ACCESS_DENIED");

  const lineage = await client.frenchWardLoeInvitation.findUnique({
    where: { reference, recipientUserId, recipientEmail: email, credentialHash },
    select: { id: true, nominationId: true, requestId: true, grantId: true, status: true, revokedAt: true, expiresAt: true },
  });
  if (!lineage) throw new LoeEntranceStatusError("invalid");
  if ((input.invitationId !== undefined && input.invitationId !== lineage.id) ||
      (input.nominationId !== undefined && input.nominationId !== lineage.nominationId) ||
      (input.requestId !== undefined && input.requestId !== lineage.requestId) ||
      (input.grantId !== undefined && input.grantId !== lineage.grantId)) {
    throw new Error("LOE_ACCESS_DENIED");
  }

  // The active session, recipient identity and exact credential were checked above.
  if (lineage.revokedAt || lineage.status === "REVOKED") throw new LoeEntranceStatusError("revoked");
  if (lineage.status === "EXPIRED" ||
      (lineage.status === "ISSUED" && lineage.expiresAt <= now)) throw new LoeEntranceStatusError("expired");

  const invitation = await client.frenchWardLoeInvitation.findFirst(mapLoeRecipientEntranceQuery({
    reference, credentialHash, recipientUserId, email, now,
    invitationId: lineage.id, nominationId: lineage.nominationId,
    requestId: lineage.requestId, grantId: lineage.grantId,
  }));
  if (!invitation?.issuedAt ||
      invitation.request.decidedByUserId !== invitation.issuedByUserId ||
      invitation.grant.issuedByUserId !== invitation.issuedByUserId ||
      invitation.nomination.reviewedByUserId !== invitation.issuedByUserId ||
      invitation.request.decidedAt?.getTime() !== invitation.issuedAt.getTime() ||
      invitation.grant.issuedAt.getTime() !== invitation.issuedAt.getTime() ||
      invitation.nomination.reviewedAt?.getTime() !== invitation.issuedAt.getTime() ||
      invitation.grant.expiresAt?.getTime() !== invitation.expiresAt.getTime()) {
    throw new Error("LOE_ACCESS_DENIED");
  }
  const direct = invitation.nomination.reference.startsWith(FW_DIRECT_LOE_REFERENCE_PREFIX);
  const stored = invitation.declarationSnapshot;
  const manifesto = stored && typeof stored === "object" && !Array.isArray(stored) && "manifesto" in stored
    ? parseManifestoBinding(stored.manifesto) : undefined;
  const declaration = { ...buildLoeDeclarationSnapshot(direct ? undefined : "the Komaas–French-Ward partnership"),
    ...(manifesto ? { manifesto } : {}),
  };
  const { digest } = require("./loeDigest.cjs") as { digest(value: unknown): string };
  if (digest(invitation.declarationSnapshot) !== invitation.declarationDigest ||
      digest(declaration) !== invitation.declarationDigest) throw new Error("LOE_ACCESS_DENIED");

  let reception;
  if (manifesto) {
    await loadManifestoPublication(client, manifesto);
    reception = await readManifestoReception(client, {
      invitationId: invitation.id, nominationId: invitation.nominationId, requestId: invitation.requestId,
      grantId: invitation.grantId, recipientUserId, institutionPartyId: invitation.nomination.member.institutionPartyId,
    }, manifesto);
  }
  return {
    manifesto, reception,
    reference: invitation.reference, declaration,
    organization: invitation.request.institutionalAffiliation,
    invitationId: invitation.id, nominationId: invitation.nominationId,
    requestId: invitation.requestId, grantId: invitation.grantId,
  };
}

import type { Prisma } from "@axpt/source-authority-join";
import { mapLoeExactGrantWhere } from "../../../../institutional-access/resolveInstitutionalAccessWithClient";

/** Physical query specimen. All identity and lineage fields must originate from
 * qualified server producers, not browser payloads. This is NOT admission. */
export function mapLoeRecipientEntranceQuery(input: Readonly<{
  reference:string; invitationId:string; nominationId:string; grantId:string; requestId:string;
  recipientUserId:string; email:string; credentialHash:string; now:Date;
}>) {
  if ([input.reference,input.invitationId,input.nominationId].some(v=>typeof v!=="string"||!v||v.trim()!==v) || !/^[a-f0-9]{64}$/.test(input.credentialHash)) throw new Error("LOE_ACCESS_DENIED");
  const grant = mapLoeExactGrantWhere(input);
  const where = {id:input.invitationId,reference:input.reference,nominationId:input.nominationId,
    requestId:input.requestId,grantId:input.grantId,recipientUserId:input.recipientUserId,recipientEmail:input.email,
    credentialHash:input.credentialHash,status:"ISSUED",issuedAt:{lte:input.now},expiresAt:{gt:input.now},revokedAt:null,consumedAt:null,
    declarationVersion:"FW-LOE-ETHICAL-2026-V2",recipientUser:{id:input.recipientUserId,email:input.email},
    nomination:{id:input.nominationId,state:"AUTHORIZED",recipientEmail:input.email,acceptedSubmission:{is:null}},
    request:grant.request,grant
  } satisfies Prisma.FrenchWardLoeInvitationWhereInput;
  // Internal selection only: snapshot must undergo canonical digest verification
  // before any browser projection. No credential hash or confidential particulars.
  const select = {id:true,reference:true,nominationId:true,requestId:true,grantId:true,recipientUserId:true,recipientEmail:true,
    issuedByUserId:true,governingOfficerId:true,issuedAt:true,expiresAt:true,declarationVersion:true,declarationSnapshot:true,declarationDigest:true,
    request:{select:{decidedByUserId:true,decidedAt:true,institutionalAffiliation:true}},grant:{select:{issuedByUserId:true,issuedAt:true,expiresAt:true}},
    nomination:{select:{reference:true,reviewedByUserId:true,reviewedAt:true,member:{select:{institutionPartyId:true}}}}
  } satisfies Prisma.FrenchWardLoeInvitationSelect;
  return {where,select};
}

/** Offline evidence serialization only: does not verify a credential or grant.
 * The future transaction owner must supply the locked canonical records and
 * persist the exact referenced acceptance access event in the same transaction. */
export const LOE_SESSION_EVIDENCE_POLICY = "FW_LOE_RECIPIENT_SESSION_VERIFICATION_V1";
export const LOE_SESSION_EVIDENCE_METHOD = "CANONICAL_PERSISTED_SESSION";
export function mapLoeSessionEvidence(input: Readonly<{
  userId:string; sessionId:string; sessionUserId:string; email:string; invitationId:string;
  requestId:string; grantId:string; accessEventId:string; submissionId:string;
  verifiedAt:Date; startedAt:Date; expiresAt:Date; status:string; invalidatedAt:Date|null; endedAt:Date|null;
}>) {
  const ids=[input.userId,input.sessionId,input.sessionUserId,input.email,input.invitationId,input.requestId,input.grantId,input.accessEventId,input.submissionId];
  if(!ids.every(v=>typeof v==="string"&&v.length>0&&v.trim()===v)||input.userId!==input.sessionUserId||
    ![input.verifiedAt,input.startedAt,input.expiresAt].every(v=>v instanceof Date&&Number.isFinite(v.getTime()))||
    input.status!=="active"||input.invalidatedAt!==null||input.endedAt!==null||input.startedAt>input.verifiedAt||input.expiresAt<=input.verifiedAt) throw new Error("LOE_SESSION_EVIDENCE_INVALID");
  const evidence={policy:LOE_SESSION_EVIDENCE_POLICY,version:1,method:LOE_SESSION_EVIDENCE_METHOD,
    userId:input.userId,sessionId:input.sessionId,email:input.email,invitationId:input.invitationId,
    requestId:input.requestId,grantId:input.grantId,accessEventId:input.accessEventId,submissionId:input.submissionId,
    verifiedAt:input.verifiedAt.toISOString(),sessionStartedAt:input.startedAt.toISOString(),sessionExpiresAt:input.expiresAt.toISOString()};
  const {digest}=require("./loeDigest.cjs") as {digest(value:unknown):string};
  return {reference:"LOE_SESSION_VERIFICATION:"+input.accessEventId,userId:input.userId,email:input.email,
    method:LOE_SESSION_EVIDENCE_METHOD,policyVersion:LOE_SESSION_EVIDENCE_POLICY,verifiedAt:input.verifiedAt,evidence,digest:digest(evidence)};
}

/** Pre-authentication eligibility query only. Does not authenticate, admit or issue.
 * Inputs are a known persisted User and exact server-resolved invitation lineage. */
export function mapLoeVisitorEligibilityQuery(input: Readonly<{
  invitationId:string; nominationId:string; grantId:string; requestId:string;
  recipientUserId:string; email:string; now:Date;
}>) {
  if ([input.invitationId,input.nominationId].some(v=>typeof v!=="string"||!v||v.trim()!==v)) throw new Error("LOE_ACCESS_DENIED");
  const grant=mapLoeExactGrantWhere(input);
  return {id:input.invitationId,nominationId:input.nominationId,grantId:input.grantId,requestId:input.requestId,
    recipientUserId:input.recipientUserId,recipientEmail:input.email,
    status:"ISSUED",issuedAt:{lte:input.now},expiresAt:{gt:input.now},revokedAt:null,consumedAt:null,
    declarationVersion:"FW-LOE-ETHICAL-2026-V2",recipientUser:{id:input.recipientUserId,email:input.email},
    nomination:{id:input.nominationId,state:"AUTHORIZED",recipientEmail:input.email,acceptedSubmission:{is:null}},
    request:grant.request,grant} satisfies Prisma.FrenchWardLoeInvitationWhereInput;
}
