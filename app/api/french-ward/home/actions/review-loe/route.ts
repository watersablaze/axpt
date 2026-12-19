import { openThresholdCorrespondence, openThresholdDraft } from "@/domains/institutions/french-ward/commercial/loe/loeCorrespondence";
import { recoverLoeDraft, requireLoeCorrespondenceKey } from "@/domains/institutions/french-ward/commercial/loe/loeCorrespondenceCustody";
import { parseLoeDraft, loeCorrespondence, type InvitationDraft } from "@/domains/institutions/french-ward/commercial/loe/loeCorrespondence";
import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
import { randomUUID } from "node:crypto";
import { recoverLoeInvitationDeliveryWithClient } from "@/domains/institutions/french-ward/commercial/loe/recoverLoeInvitationDeliveryWithClient";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { getSessionFromCookie } from "@/lib/auth/session";
import { parseReviewIntent } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { isLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import { reviewAndIssueLoeInvitationWithClient, revokeLoeInvitationWithClient } from "@/domains/institutions/french-ward/commercial/loe/reviewAndIssueLoeInvitationWithClient";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<Response> {
  if (!isLoeRuntimeEnabled()) {
    return Response.json({ error: "LOE_RUNTIME_NOT_AUTHORIZED" }, { status: 503, headers });
  }
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "LOE_INVALID_ORIGIN" }, { status: 403, headers });
  }
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal ||
      session.userId !== principal.userId || session.persistedSessionId !== principal.sessionId) {
    return Response.json({ error: "LOE_AUTHENTICATION_REQUIRED" }, { status: 401, headers });
  }
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "LOE_JSON_REQUIRED" }, { status: 415, headers });
  }
  let raw: unknown;
  try { raw = await request.json(); } catch { raw = null; }
  const envelope = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown> : {};
  const retry = envelope.decision === "RETRY_DELIVERY";
  const reference = typeof envelope.reference === "string" ? envelope.reference : "";
  const actor = { client: prisma, userId: principal.userId, sessionId: session.persistedSessionId };
  if (envelope.decision === "REVOKE_INVITATION") {
    if (Object.keys(envelope).length !== 2 || !/^LOE-[a-f0-9-]{36}$/i.test(reference)) {
      return Response.json({ error: "LOE_REVIEW_INVALID" }, { status: 400, headers });
    }
    const result = await revokeLoeInvitationWithClient({ ...actor, reference }).catch(() => null);
    return result
      ? Response.json(result, { headers })
      : Response.json({ error: "LOE_REVOCATION_NOT_CONFIRMED" }, { status: 409, headers });
  }
  let manifestoRequired = false;
  let correspondence: InvitationDraft | undefined;
  let intent: ReturnType<typeof parseReviewIntent> | undefined;
  if (retry) {
    if (Object.keys(envelope).length !== 2 || !/^LOE-[a-f0-9-]{36}$/i.test(reference)) {
      return Response.json({ error: "LOE_REVIEW_INVALID" }, { status: 400, headers });
    }
  } else {
    try {
      if (envelope.confirmed !== true || Object.keys(envelope).some(key =>
        !["nominationId", "decision", "correspondence", "confirmed", "pathway"].includes(key)) ||
        (Object.hasOwn(envelope, "pathway") && envelope.pathway !== "standalone" && envelope.pathway !== "manifesto")) {
        throw Error("Confirmation required");
      }
      manifestoRequired = envelope.pathway === "manifesto";
      const { nominationId, decision } = envelope;
      intent = parseReviewIntent({ nominationId, decision });
      correspondence = parseLoeDraft(envelope.correspondence);
    } catch {
      return Response.json({ error: "LOE_REVIEW_INVALID" }, { status: 400, headers });
    }
    if (intent?.decision !== "APPROVE_AND_ISSUE") {
      return Response.json({ error: "LOE_DECISION_UNAVAILABLE" }, { status: 422, headers });
    }
  }
  const from = process.env.FRENCH_WARD_EMAIL_FROM ?? "French-Ward <french-ward@axpt.io>";
  const replyTo = process.env.FRENCH_WARD_EMAIL_REPLY_TO ?? "french-ward@axpt.io";
  if (process.env.FW_LOE_EMAIL_DELIVERY_ENABLED !== "true" || !process.env.RESEND_API_KEY) {
    return Response.json({ error: "LOE_DELIVERY_UNAVAILABLE" }, { status: 503, headers });
  }

  try { requireLoeCorrespondenceKey(); }
  catch { return Response.json({ error: "LOE_DELIVERY_UNAVAILABLE" }, { status: 503, headers }); }

  const receipt = await (retry
    ? recoverLoeInvitationDeliveryWithClient({ ...actor, reference })
    : reviewAndIssueLoeInvitationWithClient({ ...actor, raw: intent, correspondence, manifestoRequired })
  ).catch(() => null);
  if (!receipt) {
    return Response.json({ error: retry ? "LOE_RECOVERY_NOT_CONFIRMED" : "LOE_ISSUANCE_NOT_CONFIRMED" },
      { status: 503, headers });
  }

  const url = "https://www.axpt.io/french-ward/loe-intake/" + encodeURIComponent(receipt.reference);
  let delivery: "ACCEPTED" | "FAILED" | "UNKNOWN" = "UNKNOWN";
  try {
    const { resend } = await import("@/infrastructure/email/client");
    if (retry) {
      const issued = await prisma.frenchWardLoeEvent.findUnique({
        where: { eventKey: "LOE_ISSUED:" + receipt.invitationId }, select: { metadata: true },
      });
      if (!issued) throw Error("LOE_ISSUANCE_EVENT_MISSING");
      correspondence = recoverLoeDraft(issued.metadata, receipt.invitationId);
    }
    const invitation = { url, credential: receipt.credential };
    const mail = receipt.manifestoPathway ? openThresholdCorrespondence(correspondence ?? openThresholdDraft, invitation)
      : correspondence ? loeCorrespondence(correspondence, invitation) : {
      subject: "French-Ward Letter of Expression invitation",
      text: [
        "You have been invited to submit a Letter of Expression to French-Ward.",
        "Sign in with the AXPT account for this email address and open the invitation:",
        url,
        "Enter this private invitation credential on the page: " + receipt.credential,
      ].join("\n\n"),
    };
    const result = await resend.emails.send({ from, to: receipt.recipientEmail, replyTo, ...mail },
      { idempotencyKey: "fw-loe-invite-" + receipt.invitationId });
    delivery = result.error ? "FAILED" : result.data?.id ? "ACCEPTED" : "UNKNOWN";
  } catch {
    // Issuance has already committed. The provider outcome may be unknown.
  }

  try {
    await prisma.frenchWardLoeEvent.create({
      data: {
        invitationId: receipt.invitationId, nominationId: receipt.nominationId,
        actorUserId: principal.userId, kind: "INVITATION_DELIVERY",
        eventKey: "LOE_DELIVERY:" + receipt.invitationId + ":" + randomUUID(),
        metadata: { status: delivery, retry },
      },
    });
  } catch {
    delivery = "UNKNOWN";
  }

  return Response.json({ reference: receipt.reference, delivery }, { status: retry ? 200 : 201, headers });
}
