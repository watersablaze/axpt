import { mapKomaasDirectoryMembers } from "./mapKomaasDirectoryMembers";
import type { PrismaClient } from "@prisma/client";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { getSessionFromCookie } from "@/lib/auth/session";
import { INDIVIDUAL_DELEGATION_ACCEPTANCE_V1 } from "@/domains/instruments/access/individualDelegationAcceptanceContract";
import { resolveKomaasFoundationalParticipation } from "../../../../instruments/access/komaasFoundationalParticipation";
import { resolveKomaasLoeNominationScope } from "./resolveKomaasLoeNominationScope";
import { isLoeRuntimeEnabled } from "./loeRuntimeBoundary";
import {
  projectKomaasLoeReceipt,
  type KomaasLoeMatter,
  type KomaasLoeReceipt,
} from "./loeApplicationContract";

type MattersClient = Pick<
  PrismaClient,
  "domainEvent" | "instrumentAuthority" | "institutionalCoordinationBinding" | "institutionalCoordinationMember" | "frenchWardLoeNomination"
>;

/** This server setting identifies the single independently qualified shared binding. */
export async function loadKomaasLoeMattersWithClient(params: {
  client: MattersClient;
  userId: string;
}): Promise<readonly KomaasLoeMatter[] | null> {
  const executionEnabled = isLoeRuntimeEnabled();

  const reference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE;
  if (!reference || reference.trim() !== reference) return null;

  const { client, userId } = params;
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (
    !session?.persistedSessionId ||
    !principal ||
    session.userId !== userId ||
    principal.userId !== userId ||
    principal.sessionId !== session.persistedSessionId
  ) return null;

  const now = new Date();
  const participation = await resolveKomaasFoundationalParticipation({ client, userId, email: principal.email, now });
  if (participation.stage !== "ACKNOWLEDGED") return null;
  const nominationScope = executionEnabled ? await resolveKomaasLoeNominationScope(client, userId, now) : null;

  const effective = { state: "ACTIVE" as const, effectiveAt: { lte: now }, revokedAt: null };
  const binding = await client.institutionalCoordinationBinding.findUnique({
    where: {
      reference,
      ...effective,
      instrument: { is: {
        reference: INDIVIDUAL_DELEGATION_ACCEPTANCE_V1.instrumentReference,
        kind: "COOPERATION_FRAMEWORK",
        status: { in: ["EXECUTED", "ACTIVE"] },
      } },
      authority: { is: {
        authorityClass: { not: "PROHIBITED" },
        effectiveAt: { lte: now },
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      } },
    },
    select: { id: true, instrumentId: true },
  });
  if (!binding) return null;

  const members: Array<{
    id: string;
    institutionParty: { displayName: string };
  }> = await client.institutionalCoordinationMember.findMany({
    where: {
      ...effective,
      bindingId: binding.id,
      instrumentId: binding.instrumentId,
      institutionParty: { is: { instrumentId: binding.instrumentId } },
    },
    orderBy: { id: "asc" },
    select: { id: true, institutionParty: { select: { displayName: true } } },
  });
  const legacy = mapKomaasDirectoryMembers(process.env.KOMAAS_LOE_DIRECTORY_MEMBER_IDS, members);
  const assigned = new Set(legacy.map(({ member }) => member.id));
  const mapped = [...legacy, ...members.filter(member => !assigned.has(member.id))
    .map(member => ({ displayEntryId: "member:" + member.id, member }))];
  const receipts = await loadKomaasLoeReceiptsForAuthorizedMembers(client, mapped.map(({ member }) => member.id), now);

  return mapped.map(({ displayEntryId, member }) => ({
    memberId: member.id,
    displayEntryId,
    displayName: member.institutionParty.displayName,
    status: "ACTIVE",
    canNominate: executionEnabled && nominationScope?.id === binding.id,
    receipts: receipts.get(member.id) ?? [],
  }));
}

/** Internal reader. Member IDs must come from the qualified Chamber binding. */
export async function loadKomaasLoeReceiptsForAuthorizedMembers(
  client: Pick<PrismaClient, "frenchWardLoeNomination">,
  authorizedMemberIds: readonly string[],
  now = new Date(),
): Promise<Map<string, KomaasLoeReceipt[]>> {
  const memberIds = new Set(authorizedMemberIds);
  const receipts = new Map<string, KomaasLoeReceipt[]>();
  if (!memberIds.size) return receipts;

  const nominations = await client.frenchWardLoeNomination.findMany({
    where: { memberId: { in: Array.from(memberIds) } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      memberId: true,
      reference: true,
      createdAt: true,
      state: true,
      frenchWardLoeInvitationNominationIdBack: {
        where: { issuedAt: { not: null } },
        orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { reference: true, issuedAt: true, status: true, expiresAt: true },
      },
      acceptedSubmission: {
        select: {
          nominationId: true,
          reference: true,
          submittedAt: true,
          invitation: {
            select: { nominationId: true, reference: true, issuedAt: true },
          },
        },
      },
    },
  });

  for (const row of nominations) {
    if (!memberIds.has(row.memberId)) continue;

    const submission = row.acceptedSubmission;
    if (
      submission &&
      (submission.nominationId !== row.id ||
        submission.invitation.nominationId !== row.id ||
        !submission.invitation.issuedAt)
    ) {
      throw new Error("LOE_RECEIPT_LINEAGE_INVALID");
    }

    const invitation = submission?.invitation ?? row.frenchWardLoeInvitationNominationIdBack[0];
    const receipt: KomaasLoeReceipt = projectKomaasLoeReceipt({
      nomination: { reference: row.reference, occurredAt: row.createdAt },
      invitation: invitation?.issuedAt
        ? { reference: invitation.reference, occurredAt: invitation.issuedAt }
        : null,
      submission: submission
        ? { reference: submission.reference, occurredAt: submission.submittedAt }
        : null,
    });

    const lastInvitation = row.frenchWardLoeInvitationNominationIdBack[0];
    const invitationStatus = !submission && lastInvitation
      ? lastInvitation.status === "REVOKED" ? "REVOKED"
        : lastInvitation.expiresAt <= now ? "EXPIRED" : undefined
      : undefined;
    const projected: KomaasLoeReceipt = { ...receipt, nominationState: row.state, invitationStatus };
    const memberReceipts = receipts.get(row.memberId);
    if (memberReceipts) memberReceipts.push(projected);
    else receipts.set(row.memberId, [projected]);
  }

  return receipts;
}
