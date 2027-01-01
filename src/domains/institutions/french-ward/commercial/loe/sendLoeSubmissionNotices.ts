import { prisma } from "@/infrastructure/db/prisma";
import { institutionalExpressionCorrespondence, recipientExpressionCorrespondence } from "./loeCorrespondence";
import { parseManifestoBinding } from "./manifestoReception";
import { claimLoeSubmissionNotice, resolveEcnLoeNotificationRecipient } from "./resolveEcnLoeNotificationRecipient";

type Accepted = { invitationId: string; nominationId: string; reference: string };

export async function sendLoeSubmissionNotices(receipt: Accepted) {
  if (process.env.FW_LOE_EMAIL_DELIVERY_ENABLED !== "true" || !process.env.RESEND_API_KEY) return;
  const committed = await prisma.frenchWardLoeSubmission.findFirst({
    where: { reference: receipt.reference, invitationId: receipt.invitationId, nominationId: receipt.nominationId,
      invitation: { status: "CONSUMED" } },
    select: {
      id: true, authenticatedEmail: true, recipientUserId: true, declarationSnapshot: true,
    },
  });
  if (!committed) return;
  const declaration = committed.declarationSnapshot;
  if (!declaration || typeof declaration !== "object" || Array.isArray(declaration) ||
      !("manifesto" in declaration)) return;
  parseManifestoBinding(declaration.manifesto);
  const actorUserId = committed.recipientUserId;

  const { resend } = await import("@/infrastructure/email/client");
  const from = process.env.FRENCH_WARD_EMAIL_FROM ?? "French-Ward <french-ward@axpt.io>";
  async function send(audience: "recipient" | "officer", targetUserId: string, to: string, mail: { subject: string; text: string; html: string }) {
    const key = `fw-loe-submission-${receipt.reference}-${audience}`;
    if (!await claimLoeSubmissionNotice(prisma, { key, invitationId: receipt.invitationId,
      nominationId: receipt.nominationId, actorUserId, audience, targetUserId })) return;
    let status = "UNKNOWN";
    try {
      const result = await resend.emails.send({ from, to, ...mail }, { idempotencyKey: key });
      status = result.error ? "FAILED" : result.data?.id ? "ACCEPTED" : "UNKNOWN";
    } catch {
      // Delivery failure does not invalidate an accepted Expression.
    }
    await prisma.frenchWardLoeEvent.create({ data: {
      invitationId: receipt.invitationId, nominationId: receipt.nominationId,
      actorUserId,
      eventKey: key, kind: "SUBMISSION_NOTICE", metadata: { audience, status, targetUserId }, occurredAt: new Date(),
    } });
  }

  await Promise.allSettled([
    send("recipient", committed.recipientUserId, committed.authenticatedEmail,
      recipientExpressionCorrespondence(receipt.reference)),
    (async () => {
      const officer = await resolveEcnLoeNotificationRecipient(
        prisma, process.env.FW_ECN_LOE_NOTIFICATION_USER_ID,
      );
      if (!officer) return;
      await send("officer", officer.userId, officer.email, institutionalExpressionCorrespondence());
    })(),
  ]);
}
