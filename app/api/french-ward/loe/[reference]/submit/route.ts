import { sendLoeSubmissionNotices } from "@/domains/institutions/french-ward/commercial/loe/sendLoeSubmissionNotices";
import { isSameOriginMutation } from "@/domains/auth/isSameOriginMutation";
import { createHash } from "node:crypto";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { getSessionFromCookie } from "@/lib/auth/session";
import { isLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import { submitLoeExpressionWithClient } from "@/domains/institutions/french-ward/commercial/loe/submitLoeExpressionWithClient";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request, context: { params: Promise<{ reference: string }> }): Promise<Response> {
  if (!isLoeRuntimeEnabled()) {
    return Response.json({ error: "LOE_RUNTIME_NOT_AUTHORIZED" }, { status: 503, headers });
  }
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "LOE_INVALID_ORIGIN" }, { status: 403, headers });
  }
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal ||
      principal.userId !== session.userId || principal.sessionId !== session.persistedSessionId) {
    return Response.json({ error: "LOE_AUTHENTICATION_REQUIRED" }, { status: 401, headers });
  }
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "LOE_JSON_REQUIRED" }, { status: 415, headers });
  }
  const { reference } = await context.params;
  let raw: unknown;
  try { raw = await request.json(); } catch { raw = null; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return Response.json({ error: "LOE_SUBMISSION_INVALID" }, { status: 400, headers });
  }
  const { credential, particulars, checkReceipt } = raw as Record<string, unknown>;
  if (!/^LOE-[a-f0-9-]{36}$/i.test(reference) || Object.keys(raw).length !== 2 ||
      typeof credential !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(credential) || (checkReceipt !== true && !particulars)) {
    return Response.json({ error: "LOE_SUBMISSION_INVALID" }, { status: 400, headers });
  }
  const credentialHash = createHash("sha256").update(credential).digest("hex");
  if (checkReceipt === true) {
    if (particulars !== undefined) return Response.json({ error: "LOE_SUBMISSION_INVALID" }, { status: 400, headers });
    const invitation = await prisma.frenchWardLoeInvitation.findFirst({
      where: { reference, credentialHash, recipientUserId: principal.userId, recipientEmail: principal.email },
      select: { status: true, frenchWardLoeSubmissionInvitationIdBack: { select: { reference: true, submittedAt: true } } },
    });
    if (!invitation) return Response.json({ error: "LOE_ACCESS_DENIED" }, { status: 403, headers });
    const persisted = invitation.frenchWardLoeSubmissionInvitationIdBack;
    if (invitation.status === "CONSUMED" && persisted)
      return Response.json(persisted, { headers });
    return Response.json({ error: invitation.status === "ISSUED" && !persisted
      ? "LOE_RECEIPT_NOT_FOUND" : "LOE_SUBMISSION_NOT_CONFIRMED" }, { status: 409, headers });
  }
  try {
    const receipt = await submitLoeExpressionWithClient({
      client: prisma, sessionId: session.persistedSessionId,
      reference, credentialHash,
      recipientUserId: principal.userId, email: principal.email, rawParticulars: particulars,
    });
    if (receipt.manifestoPathway) await sendLoeSubmissionNotices(receipt).catch(() => {});
    return Response.json({ reference: receipt.reference, submittedAt: receipt.submittedAt }, { status: 201, headers });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (reason === "LOE_PARTICULARS_INVALID" || reason === "LOE_PARTICULARS_MISMATCH") {
      return Response.json({ error: reason }, { status: 422, headers });
    }
    if (reason === "LOE_ACCESS_DENIED") {
      return Response.json({ error: "LOE_ACCESS_DENIED" }, { status: 403, headers });
    }
    return Response.json({ error: "LOE_SUBMISSION_NOT_CONFIRMED" }, { status: 409, headers });
  }
}
