import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import {
  FRENCH_WARD_ACTION,
  resolveFrenchWardActionAuthorityWithClient,
} from "../../governance/resolveFrenchWardActionAuthorityWithClient";
import { approvalRow, type LoeReviewRow } from "./loeApplicationContract";
import { isLoeRuntimeEnabled } from "./loeRuntimeBoundary";

type LoeWorkspaceClient = Pick<
  PrismaClient,
  "frenchWardGoverningOfficer" | "frenchWardLoeNomination" | "instrumentAuthority" | "instrumentEvidence"
>;

/** Returns null when the review queue is held or the signed-in user is ineligible. */
export async function loadFrenchWardLoeWorkspaceWithClient(params: {
  client: LoeWorkspaceClient;
  userId: string;
}): Promise<readonly LoeReviewRow[] | null> {
  if (!isLoeRuntimeEnabled()) return null;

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
      recipientEmail: true,
      recipientPosition: true,
      state: true,
      member: { select: { institutionParty: { select: { displayName: true } } } },
      frenchWardLoeInvitationNominationIdBack: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1,
        select: { reference: true, status: true, expiresAt: true },
      },
      acceptedSubmission: { select: { reference: true } },
    },
  });

  return nominations.map((nomination: Prisma.FrenchWardLoeNominationGetPayload<{ include: { member: { include: { institutionParty: true } }; frenchWardLoeInvitationNominationIdBack: true; acceptedSubmission: true } }>) => {
    const invitation = nomination.frenchWardLoeInvitationNominationIdBack[0];
    return {
      ...approvalRow(nomination),
      institutionName: nomination.member.institutionParty.displayName,
      invitation: invitation ? {
        reference: invitation.reference,
        status: invitation.status === "ISSUED" && invitation.expiresAt <= now ? "EXPIRED" : invitation.status,
      } : undefined,
      submissionReference: nomination.acceptedSubmission?.reference,
    };
  });
}
