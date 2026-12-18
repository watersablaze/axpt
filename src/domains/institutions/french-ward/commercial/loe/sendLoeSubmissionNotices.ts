import { prisma } from "@/infrastructure/db/prisma";
import { resolveFrenchWardActionAuthorityWithClient } from "../../governance/resolveFrenchWardActionAuthorityWithClient";

type Accepted = { invitationId: string; nominationId: string; reference: string };

export async function sendLoeSubmissionNotices(receipt: Accepted) {
  if (process.env.FW_LOE_EMAIL_DELIVERY_ENABLED !== "true" || !process.env.RESEND_API_KEY) return;
  const committed = await prisma.frenchWardLoeSubmission.findFirst({
    where: { reference: receipt.reference, invitationId: receipt.invitationId, nominationId: receipt.nominationId,
      invitation: { status: "CONSUMED" } },
    select: {
      id: true, authenticatedEmail: true, recipientUserId: true,
      invitation: { select: { issuedByUserId: true,
        governingOfficer: { select: { userId: true, user: { select: { email: true } } } } } },
    },
  });
  if (!committed) return;
  const actorUserId = committed.recipientUserId;

  const { resend } = await import("@/infrastructure/email/client");
  const from = process.env.FRENCH_WARD_EMAIL_FROM ?? "French-Ward <french-ward@axpt.io>";
  async function send(audience: "recipient" | "officer", to: string, subject: string, text: string) {
    const key = `fw-loe-submission-${receipt.reference}-${audience}`;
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
      eventKey: key, kind: "SUBMISSION_NOTICE", metadata: { audience, status }, occurredAt: new Date(),
    } });
  }

  const officer = committed.invitation.governingOfficer;
  await Promise.allSettled([
    send("recipient", committed.authenticatedEmail, "Your Letter of Expression has been received",
      `Komaas · French-Ward Coordination\n\nYour Expression has been received for institutional review.\n\nSubmission reference: ${receipt.reference}\n\nReceipt does not constitute institutional membership, commercial acceptance or contractual commitment.`),
    (async () => {
      if (officer.userId !== committed.invitation.issuedByUserId) return;
      const authority = await resolveFrenchWardActionAuthorityWithClient({
        client: prisma, userId: officer.userId, action: "REVIEW_LOE_SUBMISSION",
      });
      if (!authority.allowed) return;
      await send("officer", officer.user.email, "Letter of Expression received for review",
        "A new institutional Letter of Expression has been registered. Sign in to the authorized French-Ward workspace to review it.");
    })(),
  ]);
}
