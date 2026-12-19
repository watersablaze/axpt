import type { PrismaClient } from "@prisma/client";

// Receipt notification only. This is not an action authority, workspace grant,
// review permission or permission to approve an Expression.
export async function resolveEcnLoeNotificationRecipient(
  client: Pick<PrismaClient, "frenchWardGoverningOfficer">,
  designatedUserId: string | undefined,
  now = new Date(),
) {
  if (!designatedUserId || designatedUserId.trim() !== designatedUserId ||
      !Number.isFinite(now.getTime())) return null;

  const officer = await client.frenchWardGoverningOfficer.findFirst({
    where: {
      reference: "FW-GOV-002", userId: designatedUserId,
      status: "ACTIVE", endedAt: null, recognizedAt: { lte: now },
    },
    select: {
      reference: true, userId: true, status: true, endedAt: true, recognizedAt: true,
      user: { select: { id: true, email: true } },
    },
  });
  if (!officer || officer.reference !== "FW-GOV-002" ||
      officer.userId !== designatedUserId || officer.user.id !== designatedUserId ||
      officer.status !== "ACTIVE" || officer.endedAt !== null ||
      !Number.isFinite(officer.recognizedAt.getTime()) || officer.recognizedAt > now ||
      typeof officer.user.email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(officer.user.email)) return null;
  return { userId: officer.user.id, email: officer.user.email };
}

// An append-only, unique claim precedes provider dispatch. A previously
// claimed or completed notice is not replayed automatically (including
// unknown provider outcomes); its attributable evidence remains intact.
export async function claimLoeSubmissionNotice(
  client: Pick<PrismaClient, "frenchWardLoeEvent">,
  input: {
    key: string; invitationId: string; nominationId: string;
    actorUserId: string; audience: "recipient" | "officer"; targetUserId: string;
  },
) {
  if (await client.frenchWardLoeEvent.findUnique({
    where: { eventKey: input.key }, select: { id: true },
  })) return false;
  try {
    await client.frenchWardLoeEvent.create({ data: {
      invitationId: input.invitationId, nominationId: input.nominationId,
      actorUserId: input.actorUserId, eventKey: input.key + "-claim",
      kind: "SUBMISSION_NOTICE", metadata: {
        audience: input.audience, status: "CLAIMED", targetUserId: input.targetUserId,
      }, occurredAt: new Date(),
    } });
    return true;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") return false;
    throw error;
  }
}
