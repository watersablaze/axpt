import { resolveFrenchWardActionAuthorityWithClient } from "../../governance/resolveFrenchWardActionAuthorityWithClient";
import { assertLoeRuntimeEnabled } from "./loeRuntimeBoundary";
import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";

import { resolveIndividualDelegationAcceptanceWithClient } from "../../../../instruments/access/resolveIndividualDelegationAcceptanceWithClient";

type ActorAuthorityInput =
  | {
      action: "NOMINATE_LOE_RECIPIENT";
      client: Pick<Prisma.TransactionClient, "instrumentDelegationAcceptance">;
      lineage: Parameters<typeof exactNominationLineageQueries>[0];
      sessionId: string;
      now: Date;
    }
  | {
      action: Exclude<LoeActorAction, "NOMINATE_LOE_RECIPIENT">;
      client: Prisma.TransactionClient;
      userId: string;
      sessionId: string;
      nominationId?: string;
      invitationId?: string;
      now: Date;
    };

/** Called by the owning transaction after its session, admission and lineage checks. */
export async function resolveLoeActorAuthorityWithClient(input: ActorAuthorityInput): Promise<void> {
  assertLoeRuntimeEnabled();
  if (input.action !== "NOMINATE_LOE_RECIPIENT") {
    if (input.action !== "REVIEW_LOE_NOMINATION" && input.action !== "ISSUE_LOE_INVITATION" &&
        input.action !== "REVOKE_LOE_INVITATION") {
      return Promise.reject(new Error("LOE_ACTION_ENTITLEMENT_UNQUALIFIED"));
    }
    const review = input as Extract<ActorAuthorityInput, { userId: string }>;
    const decision = await resolveFrenchWardActionAuthorityWithClient({
      client: review.client, userId: review.userId, action: review.action,
    });
    if (!decision.allowed) throw new Error("LOE_ACTION_ENTITLEMENT_UNQUALIFIED");
    return;
  }
  const { client, lineage, now } = input as Extract<
    ActorAuthorityInput, { action: "NOMINATE_LOE_RECIPIENT" }
  >;
  const decision = await resolveIndividualDelegationAcceptanceWithClient({
    client, delegatedAuthorityId: lineage.nominationAuthorityId, recipientUserId: lineage.userId,
    authorityKey: KOMAAS_LOE_NOMINATION_V1.authorityKey, now,
  });
  if (!decision.allowed) throw new Error("LOE_ACTION_ENTITLEMENT_UNQUALIFIED");
}

export const KOMAAS_LOE_NOMINATION_V1 = Object.freeze({
  contractVersion:1, instrumentReference:"KG-FWI-PA-2026-001", authorityKey:"KOMAAS_LOE_NOMINATION_V1",
  authorityClass:"DELEGATED", action:"NOMINATE_LOE_RECIPIENT", resourceReference:"french-ward:loe-intake:v1", capability:"NOMINATE"
} as const);
export const LOE_ACTOR_ACTIONS = ["NOMINATE_LOE_RECIPIENT", "REVIEW_LOE_NOMINATION", "ISSUE_LOE_INVITATION", "REVIEW_LOE_SUBMISSION", "REVOKE_LOE_INVITATION"] as const;
export type LoeActorAction = typeof LOE_ACTOR_ACTIONS[number];
const filled = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.trim() === v;
type Denial = Readonly<{allowed:false; reason:string}>;
const deny = (reason:string):Denial => ({allowed:false,reason});

/** Offline read-side prequalification only. A standing record is not an action entitlement.
 * No positive decision, bearer token, or reusable authority object is emitted. */
export async function inspectLoeFrenchWardStanding(params: {
  client: Pick<PrismaClient,"frenchWardGoverningOfficer">;
  userId: string; action: LoeActorAction; now: Date;
}): Promise<Denial> {
  if (!filled(params.userId) || !Number.isFinite(params.now.getTime())) return deny("INVALID_IDENTITY");
  if (params.action !== "REVIEW_LOE_NOMINATION" && params.action !== "ISSUE_LOE_INVITATION" && params.action !== "REVIEW_LOE_SUBMISSION" && params.action !== "REVOKE_LOE_INVITATION") return deny("ACTION_RESTRICTED");
  const s = await params.client.frenchWardGoverningOfficer.findUnique({where:{userId:params.userId},select:{reference:true,userId:true,status:true,recognizedAt:true,endedAt:true}});
  if (!s || s.userId !== params.userId || s.status !== "ACTIVE" || s.endedAt !== null || !Number.isFinite(s.recognizedAt.getTime()) || s.recognizedAt > params.now) return deny("GOVERNING_STANDING_INEFFECTIVE");
  if ((params.action === "REVIEW_LOE_NOMINATION" || params.action === "ISSUE_LOE_INVITATION") && s.reference !== "FW-GOV-002") return deny("GOVERNING_REFERENCE_MISMATCH");
  return deny("ACTION_ENTITLEMENT_UNQUALIFIED");
}

/** Query candidate membership and purpose-specific authority under the exact relationship.
 * Inputs are server-owned identifiers, not authenticated evidence. Never grants competence.
 * Delegation competence, protected admission and exact condition policy remain unqualified. */
export function nominationAuthorityCandidateQuery(p:{userId:string;memberId:string;bindingId:string;instrumentId:string;now:Date}): Prisma.InstitutionalCoordinationMemberWhereInput {
  if (![p.userId,p.memberId,p.bindingId,p.instrumentId].every(filled) || !Number.isFinite(p.now.getTime()) || /^(asset|royal)-\d+$/.test(p.memberId)) throw new Error("INVALID_NOMINATION_AUTHORITY_CONTEXT");
  return {id:p.memberId,bindingId:p.bindingId,instrumentId:p.instrumentId,state:"ACTIVE",effectiveAt:{lte:p.now},revokedAt:null,
    institutionParty:{is:{instrumentId:p.instrumentId}},
    binding:{is:{id:p.bindingId,instrumentId:p.instrumentId,representativeUserId:p.userId,state:"ACTIVE",effectiveAt:{lte:p.now},revokedAt:null,
      instrument:{is:{reference:"KG-FWI-PA-2026-001",kind:"COOPERATION_FRAMEWORK",status:{in:["EXECUTED","ACTIVE"]}}},
      representativeParty:{is:{instrumentId:p.instrumentId,userId:p.userId}},
    }}};
}

/** Separate authority candidate lookup: binding authority is not assumed to be nomination authority. */
export function nominationInstrumentAuthorityQuery(p:{userId:string;instrumentId:string;now:Date}): Prisma.InstrumentAuthorityWhereInput {
  if (!filled(p.userId) || !filled(p.instrumentId) || !Number.isFinite(p.now.getTime())) throw new Error("INVALID_NOMINATION_AUTHORITY_CONTEXT");
  return {instrumentId:p.instrumentId,action:"NOMINATE_LOE_RECIPIENT",revokedAt:null,effectiveAt:{lte:p.now},OR:[{expiresAt:null},{expiresAt:{gt:p.now}}],holderParty:{is:{instrumentId:p.instrumentId,userId:p.userId}}};
}

/** Offline exact-lineage query specimen. The policy identifiers must come from a
 * separately qualified server-owned policy; this query never grants authority. */
export function exactNominationLineageQueries(p: Parameters<typeof nominationAuthorityCandidateQuery>[0] & {
  memberPartyId:string; memberEvidenceId:string; institutionPartyId:string;
  representativePartyId:string; instrumentVersionId:string; roomId:string;
  bindingAuthorityId:string; bindingEvidenceId:string; nominationAuthorityId:string;
  authorityKey:string; resourceReference:string; capability:string;
  acceptanceId:string; issuerAuthorityId:string; issuerPartyId:string; issuerUserId:string;
  acceptorAuthorityId:string; acceptorPartyId:string; acceptedByUserId:string;
  evidenceId:string; evidenceContentHash:string;
}) {
  const {now}=p;
  const policy=KOMAAS_LOE_NOMINATION_V1;
  if(p.authorityKey!==policy.authorityKey || p.resourceReference!==policy.resourceReference || p.capability!==policy.capability) throw new Error("LOE_NOMINATION_POLICY_MISMATCH");
  const base=nominationAuthorityCandidateQuery(p);
  const ids=[p.memberPartyId,p.memberEvidenceId,p.institutionPartyId,p.representativePartyId,p.instrumentVersionId,p.roomId,p.bindingAuthorityId,p.bindingEvidenceId,p.nominationAuthorityId,p.authorityKey,p.resourceReference,p.capability,p.acceptanceId,p.issuerAuthorityId,p.issuerPartyId,p.issuerUserId,p.acceptorAuthorityId,p.acceptorPartyId,p.acceptedByUserId,p.evidenceId];
  if (!ids.every(filled)||p.issuerUserId===p.acceptedByUserId||p.issuerAuthorityId===p.acceptorAuthorityId||p.bindingAuthorityId===p.nominationAuthorityId||! /^[a-f0-9]{64}$/.test(p.evidenceContentHash)) throw new Error("INVALID_EXACT_NOMINATION_LINEAGE");
  const active={revokedAt:null,effectiveAt:{lte:now},OR:[{expiresAt:null},{expiresAt:{gt:now}}]};
  const member={AND:[base,{institutionPartyId:p.memberPartyId,evidenceId:p.memberEvidenceId,evidence:{is:{instrumentId:p.instrumentId}},binding:{is:{institutionPartyId:p.institutionPartyId,representativePartyId:p.representativePartyId,instrumentVersionId:p.instrumentVersionId,roomId:p.roomId,authorityId:p.bindingAuthorityId,evidenceId:p.bindingEvidenceId,authority:{is:{...active,instrumentId:p.instrumentId,holderPartyId:p.representativePartyId}},evidence:{is:{instrumentId:p.instrumentId}}}}}]} satisfies Prisma.InstitutionalCoordinationMemberWhereInput;
  const delegation={id:p.acceptanceId,instrumentId:p.instrumentId,delegatedAuthorityId:p.nominationAuthorityId,holderPartyId:p.representativePartyId,recipientUserId:p.userId,contractVersion:1,action:"NOMINATE_LOE_RECIPIENT",resourceReference:p.resourceReference,capability:p.capability,issuedAt:{lte:now},acceptedAt:{lte:now},effectiveAt:{lte:now},withdrawnAt:null,OR:[{expiresAt:null},{expiresAt:{gt:now}}],issuerAuthorityId:p.issuerAuthorityId,issuerPartyId:p.issuerPartyId,issuerUserId:p.issuerUserId,acceptorAuthorityId:p.acceptorAuthorityId,acceptorPartyId:p.acceptorPartyId,acceptedByUserId:p.acceptedByUserId,evidenceId:p.evidenceId,evidenceContentHash:p.evidenceContentHash,evidence:{is:{instrumentId:p.instrumentId,contentHash:p.evidenceContentHash}},issuerParty:{is:{instrumentId:p.instrumentId,userId:p.issuerUserId}},acceptorParty:{is:{instrumentId:p.instrumentId,userId:p.acceptedByUserId}},issuerAuthority:{is:{...active,instrumentId:p.instrumentId,holderPartyId:p.issuerPartyId,action:"ISSUE_INDIVIDUAL_DELEGATION"}},acceptorAuthority:{is:{...active,instrumentId:p.instrumentId,holderPartyId:p.acceptorPartyId,action:"ACCEPT_INDIVIDUAL_DELEGATION"}}} satisfies Prisma.InstrumentDelegationAcceptanceWhereInput;
  const authority={AND:[nominationInstrumentAuthorityQuery(p),{id:p.nominationAuthorityId,authorityKey:p.authorityKey,authorityClass:"DELEGATED",holderPartyId:p.representativePartyId,delegationAcceptances_delegatedAuthority:{some:delegation}}]} satisfies Prisma.InstrumentAuthorityWhereInput;
  return {member,authority,delegation};
}

/** Exact action requirements for review; not an entitlement decision.
 * Root evidence owner and instrument-derived entitlement remain unqualified. */
export function describeLoeFrenchWardActionRequirement(action:unknown) {
  switch(action) {
    case "REVIEW_LOE_NOMINATION": return {action,resourceKind:"NOMINATION",requiresFwGov002:true,requiresIndependentRoot:true} as const;
    case "ISSUE_LOE_INVITATION": return {action,resourceKind:"NOMINATION",requiresFwGov002:true,requiresIndependentRoot:true} as const;
    case "REVIEW_LOE_SUBMISSION": return {action,resourceKind:"SUBMISSION",requiresIndependentRoot:true} as const;
    case "REVOKE_LOE_INVITATION": return {action,resourceKind:"INVITATION",requiresIndependentRoot:true} as const;
    default: throw new Error("ACTION_RESTRICTED");
  }
}
