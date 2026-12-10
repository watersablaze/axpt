import { FW_DIRECT_LOE_REFERENCE_PREFIX } from "./resolveFrenchWardDirectLoeScope";
import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import {
  FRENCH_WARD_ACTION,
  resolveFrenchWardActionAuthorityWithClient,
} from "../../governance/resolveFrenchWardActionAuthorityWithClient";
import { approvalRow, type LoeReviewRow } from "./loeApplicationContract";

type LoeWorkspaceClient = Pick<
  PrismaClient,
  "frenchWardGoverningOfficer" | "frenchWardLoeNomination" | "instrumentAuthority" | "instrumentEvidence"
>;

/** Read visibility follows the exact governing authority independently of runtime execution. */
export async function loadFrenchWardLoeWorkspaceWithClient(params: {
  client: LoeWorkspaceClient;
  userId: string;
}): Promise<readonly LoeReviewRow[] | null> {
  const { client, userId } = params;
  const authority = await resolveFrenchWardActionAuthorityWithClient({
    client,
    userId,
    action: FRENCH_WARD_ACTION.REVIEW_LOE_NOMINATION,
  });
  if (!authority.allowed) return null;

  const bindingReference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE ?? "";
  if (!bindingReference || bindingReference.trim() !== bindingReference) return null;
  const now = new Date();
  const effective = { state: "ACTIVE" as const, effectiveAt: { lte: now }, revokedAt: null };
  const nominations = await client.frenchWardLoeNomination.findMany({
    where: {
      state: { in: ["NOMINATED", "UNDER_REVIEW", "AUTHORIZED", "DECLINED", "WITHDRAWN"] },
      member: { is: { ...effective, binding: { is: {
        ...effective, reference: bindingReference,
        instrument: { is: { reference: "KG-FWI-PA-2026-001", kind: "COOPERATION_FRAMEWORK",
          status: { in: ["EXECUTED", "ACTIVE"] } } },
      } } } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      reference: true,
      memberId: true,
      recipientName: true,
      nominatorUser: { select: { displayName: true } },
      recipientEmail: true,
      recipientPosition: true,
      state: true,
      member: { select: { institutionParty: { select: { displayName: true } } } },
      frenchWardLoeInvitationNominationIdBack: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1,
        select: {
          reference: true, status: true, expiresAt: true, issuedByUserId: true, consumedAt: true, revokedAt: true,
          frenchWardLoeEventInvitationIdBack: {
            where: { kind: "INVITATION_DELIVERY", metadata: { path: ["status"], equals: "ACCEPTED" } },
            take: 1,
            select: { id: true },
          },
        },
      },
      acceptedSubmission: { select: { reference: true } },
    },
  });

  type WorkspaceNomination = Prisma.FrenchWardLoeNominationGetPayload<{
    include: {
      member: { include: { institutionParty: true } };
      frenchWardLoeInvitationNominationIdBack: {
        include: { frenchWardLoeEventInvitationIdBack: { select: { id: true } } };
      };
      acceptedSubmission: true;
      nominatorUser: { select: { displayName: true } };
    };
  }>;
  return nominations.map((nomination: WorkspaceNomination) => {
    const invitation = nomination.frenchWardLoeInvitationNominationIdBack[0];
    const deliveryAccepted = Boolean(invitation?.frenchWardLoeEventInvitationIdBack.length);
    return {
      ...approvalRow(nomination),
      directOrigination: nomination.reference.startsWith(FW_DIRECT_LOE_REFERENCE_PREFIX),
      nominatorName: nomination.nominatorUser.displayName?.trim() || "Authenticated Chamber coordinator",
      institutionName: nomination.member.institutionParty.displayName,
      invitation: invitation ? {
        reference: invitation.reference,
        deliveryAccepted,
        canRetry: !deliveryAccepted && invitation.issuedByUserId === userId &&
          invitation.status === "ISSUED" && invitation.expiresAt > now &&
          invitation.revokedAt === null && invitation.consumedAt === null &&
          nomination.state === "AUTHORIZED" && !nomination.acceptedSubmission &&
          process.env.FW_LOE_EMAIL_DELIVERY_ENABLED === "true" && Boolean(process.env.RESEND_API_KEY),
        status: invitation.status === "ISSUED" && invitation.expiresAt <= now ? "EXPIRED" : invitation.status,
      } : undefined,
      submissionReference: nomination.acceptedSubmission?.reference,
    };
  });
}
