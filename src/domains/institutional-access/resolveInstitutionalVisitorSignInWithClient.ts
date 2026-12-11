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

/**
 * Room-only visitor eligibility is an authentication basis,
 * not a publication grant or an administrative permission.
 */
async function hasExactStudioRoomVisitorCandidate(
  client: Partial<Pick<PrismaClient, "$queryRaw">>,
  userId: string,
  email: string,
  now: Date,
): Promise<boolean> {
  if (
    !client.$queryRaw ||
    !userId ||
    !email ||
    !Number.isFinite(now.getTime())
  ) return false;

  // Preserve existing authentication on deployments where
  // Studio Room persistence has not yet been established.
  const [catalog] = await client.$queryRaw<
    { available: boolean }[]
  >`
    SELECT to_regclass(
      'public."StudioRoomManifest"'
    ) IS NOT NULL AS available
  `;

  if (!catalog?.available) return false;

  const [match] = await client.$queryRaw<
    { allowed: boolean }[]
  >`
    SELECT EXISTS (
      SELECT 1
      FROM "InstitutionalAccessGrant" g
      JOIN "InstitutionalAccessRequest" r
        ON r.id = g."requestId"
      JOIN "User" u
        ON u.id = g."recipientUserId"
      JOIN "StudioRoomManifest" m
        ON g."resourceReference" =
          'studio-room:' || m."roomId"
      WHERE m.state = 'OPEN'
        AND m."receptionVersionId" IS NOT NULL
        AND g.scope::text = 'STUDIO_ROOM_VIEW'
        AND g."resourceVersion" = 1
        AND g."recipientUserId" = ${userId}
        AND g."recipientEmail" = ${email}
        AND u.email = ${email}
        AND g."issuedAt" <= ${now}
        AND g."expiresAt" > ${now}
        AND g."revokedAt" IS NULL
        AND r.status = 'APPROVED'
        AND r.scope = g.scope
        AND r."resourceReference" =
          g."resourceReference"
        AND r."resourceVersion" =
          g."resourceVersion"
        AND r."requesterEmail" = ${email}
    ) AS allowed
  `;

  return match?.allowed === true;
}

export async function resolveInstitutionalVisitorSignInWithClient(params: {
  client: Pick<PrismaClient, "institutionalAccessGrant"> & Partial<Pick<PrismaClient, "$queryRaw">> & Partial<LoeVisitorClient> & Partial<Pick<PrismaClient, "instrumentAuthority" | "instrumentDelegationAcceptance" | "domainEvent">>;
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

  // Independently authorized Room reviewers can authenticate
  // without holding any individual publication grant.
  if (await hasExactStudioRoomVisitorCandidate(
    params.client, params.userId, email, now,
  )) {
    return {
      eligible: true,
      audience: "INSTITUTIONAL_VISITOR",
    } as const;
  }

  return existing;
}
