import { prisma } from "@/infrastructure/db/prisma";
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
  async function send(audience: "recipient" | "officer", targetUserId: string, to: string, subject: string, text: string) {
    const key = `fw-loe-submission-${receipt.reference}-${audience}`;
    if (!await claimLoeSubmissionNotice(prisma, { key, invitationId: receipt.invitationId,
      nominationId: receipt.nominationId, actorUserId, audience, targetUserId })) return;
    let status = "UNKNOWN";
    try {
      const result = await resend.emails.send({ from, to, subject, text }, { idempotencyKey: key });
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
    send("recipient", committed.recipientUserId, committed.authenticatedEmail, "Your Letter of Expression has been received",
      `Komaas · French-Ward Coordination\n\nYour Expression has been received for institutional review.\n\nSubmission reference: ${receipt.reference}\n\nReceipt does not constitute institutional membership, commercial acceptance or contractual commitment.`),
    (async () => {
      const officer = await resolveEcnLoeNotificationRecipient(
        prisma, process.env.FW_ECN_LOE_NOTIFICATION_USER_ID,
      );
      if (!officer) return;
      await send("officer", officer.userId, officer.email, "Letter of Expression registered",
        "An Eco-Nommo Letter of Expression has been registered.\n\nSign in to the governed AXPT environment: https://www.axpt.io/french-ward/home\n\nThis notification confirms receipt only.");
    })(),
  ]);
}
