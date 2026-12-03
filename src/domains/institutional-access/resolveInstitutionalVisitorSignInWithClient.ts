import type { PrismaClient } from "@prisma/client";
import { resolveIndividualDelegationAcceptanceWithClient } from "../instruments/access/resolveIndividualDelegationAcceptanceWithClient";
import { resolveKomaasFoundationalParticipation } from "../instruments/access/komaasFoundationalParticipation";
import { INDIVIDUAL_DELEGATION_ACCEPTANCE_V1 as CHAMBER_ENTRY } from "../instruments/access/individualDelegationAcceptanceContract";
import { resolveInstitutionalSignInEligibility } from "../auth/resolveInstitutionalSignInEligibility";
import { resolveInstitutionalAccessWithClient } from "./resolveInstitutionalAccessWithClient";

import type { Prisma } from "@axpt/source-authority-join";
import { isLoeRuntimeEnabled } from "../institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import { mapLoeVisitorEligibilityQuery } from "../institutions/french-ward/commercial/loe/resolveLoeRecipientEntranceWithClient";

type LoeVisitorClient = Pick<Prisma.TransactionClient,"frenchWardLoeInvitation">;

/** Read-only purpose-specific candidate qualification. No Session or entrance grant. */
async function hasExactLoeVisitorCandidate(client:LoeVisitorClient,userId:string,email:string,now:Date):Promise<boolean> {
  const rows=await client.frenchWardLoeInvitation.findMany({where:{recipientUserId:userId,recipientEmail:email,status:"ISSUED",issuedAt:{lte:now},expiresAt:{gt:now},revokedAt:null,consumedAt:null},select:{id:true,nominationId:true,requestId:true,grantId:true}});
  for(const row of rows) {
    const match=await client.frenchWardLoeInvitation.findFirst({where:mapLoeVisitorEligibilityQuery({invitationId:row.id,nominationId:row.nominationId,requestId:row.requestId,grantId:row.grantId,recipientUserId:userId,email,now}),select:{id:true}});
    if(match?.id===row.id) return true;
  }
  return false;
}

export async function resolveInstitutionalVisitorSignInWithClient(params: {
  client: Pick<PrismaClient, "institutionalAccessGrant"> & Partial<LoeVisitorClient> & Partial<Pick<PrismaClient, "instrumentAuthority" | "instrumentDelegationAcceptance" | "domainEvent">>;
  userId: string;
  email: string;
  roles?: string[];
  permissions?: string[];
  frenchWardGoverningStanding?: {
    status: string;
    endedAt?: Date | null;
  } | null;
  frenchWardInstitutionalParticipant?: {
    status: string;
    endedAt?: Date | null;
  } | null;
  representativeProgramParticipants?: Array<{ standing: string }>;
  now?: Date;
}) {
  const existing = resolveInstitutionalSignInEligibility(params);
  if (existing.eligible) return existing;

  const email = params.email.trim().toLowerCase();
  if (!params.userId || !email) return existing;

  const now = params.now ?? new Date();
  const candidates = await params.client.institutionalAccessGrant.findMany({
    where: {
      recipientUserId: params.userId,
      recipientEmail: email,
      issuedAt: { lte: now },
      expiresAt: { gt: now },
      revokedAt: null,
      scope: { in: ["PROFILE_VIEW", "SOURCE_AUTHORITY_VIEW", "SUPPORTING_DOCUMENT_VIEW", "LOI_INTAKE_ACCESS"] },
    },
    select: {
      scope: true,
      resourceReference: true,
      resourceVersion: true,
    },
  });

  for (const candidate of candidates) {
    if (
      candidate.scope !== "PROFILE_VIEW" &&
      candidate.scope !== "SOURCE_AUTHORITY_VIEW" &&
      candidate.scope !== "SUPPORTING_DOCUMENT_VIEW" &&
      candidate.scope !== "LOI_INTAKE_ACCESS"
    ) continue;

    const access = await resolveInstitutionalAccessWithClient({
      client: params.client,
      identity: { userId: params.userId, email },
      scope: candidate.scope,
      action: candidate.scope === "LOI_INTAKE_ACCESS" ? "VIEW_FORM" : "VIEW",
      resourceReference: candidate.resourceReference,
      resourceVersion: candidate.resourceVersion,
      now,
    });

    if (access.allowed) {
      return {
        eligible: true,
        audience: "INSTITUTIONAL_VISITOR",
      } as const;
    }
  }

  // Registered, independently approved Chamber delegation permits email-PIN
  // sign-in, but does not replace personal acknowledgment or Chamber admission.
  // Both PIN request and PIN verification invoke this same resolver.
  if (params.client.instrumentAuthority && params.client.instrumentDelegationAcceptance) {
    const rows = await params.client.instrumentAuthority.findMany({
      where: {
        authorityKey: CHAMBER_ENTRY.authorityKey,
        holderParty: {is: {userId: params.userId}},
        instrument: {is: {
          reference: CHAMBER_ENTRY.instrumentReference,
          kind: "COOPERATION_FRAMEWORK",
          status: {in: ["EXECUTED", "ACTIVE"]},
        }},
      },
      select: {id:true}, take:2,
    });
    if (rows.length === 1) {
      const standing = await resolveIndividualDelegationAcceptanceWithClient({
        client: {instrumentDelegationAcceptance:params.client.instrumentDelegationAcceptance},
        delegatedAuthorityId:rows[0].id,
        recipientUserId:params.userId,
        authorityKey:CHAMBER_ENTRY.authorityKey,
        now,
      });
      if (standing.allowed) return {eligible:true,audience:"INSTITUTIONAL_VISITOR"} as const;
    }
  }

  // Foundational workspace eligibility is invitation-scoped, not operative
  // institutional delegation. Its revocation and exact documentary pin are
  // rechecked in both PIN request and PIN verification and for live sessions.
  if (params.client.domainEvent) {
    const participation = await resolveKomaasFoundationalParticipation({
      client: {domainEvent: params.client.domainEvent}, userId: params.userId, email, now,
    });
    if (participation.stage === "INVITED" || participation.stage === "ACKNOWLEDGED") {
      return { eligible: true, audience: "INSTITUTIONAL_VISITOR" } as const;
    }
  }

  // Remains unreachable while operational LOE activation is withheld.
  // Existing consumers without the additional delegate retain their original behavior.
  if (isLoeRuntimeEnabled() && params.client.frenchWardLoeInvitation && Number.isFinite(now.getTime())) {
    if(await hasExactLoeVisitorCandidate({frenchWardLoeInvitation:params.client.frenchWardLoeInvitation},params.userId,email,now)) {
      return {eligible:true,audience:"INSTITUTIONAL_VISITOR"} as const;
    }
  }

  return existing;
}
