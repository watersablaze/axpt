import { assertManifestoIssuance, parseManifestoBinding, verifiedManifestoManuscript } from "./manifestoReception";
import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { assertLoeRuntimeEnabled, acquireLoeRowLocksInTransaction, runLoeOwnedTransaction } from "./loeRuntimeBoundary";
import { mapLoeExactGrantWhere } from "../../../../institutional-access/resolveInstitutionalAccessWithClient";
import { resolveLoeActorAuthorityWithClient } from "./resolveLoeActorAuthorityWithClient";
import { deriveLoeInvitationCredential } from "./loeInvitationCredential";

export async function recoverLoeInvitationDeliveryWithClient(input: {
  client: PrismaClient; reference: string; userId: string; sessionId: string;
}) {
  assertLoeRuntimeEnabled();
  const { client, reference, userId, sessionId } = input;
  const authorityId = process.env.FW_LOE_SEND_AUTHORITY_ID ?? "";
  const bindingReference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE ?? "";
  if (!authorityId || !bindingReference || !/^LOE-[a-f0-9-]{36}$/i.test(reference)) {
    throw new Error("LOE_RECOVERY_DENIED");
  }
  const seed = await client.frenchWardLoeInvitation.findUnique({
    where: { reference, issuedByUserId: userId },
    select: { id: true, nominationId: true, governingOfficerId: true, requestId: true, grantId: true, recipientUserId: true },
  });
  if (!seed) throw new Error("LOE_RECOVERY_DENIED");

  return runLoeOwnedTransaction(client, async tx => {
    await acquireLoeRowLocksInTransaction(tx, [
      { table: "InstrumentAuthority", id: authorityId },
      { table: "User", id: userId }, { table: "User", id: seed.recipientUserId },
      { table: "Session", id: sessionId },
      { table: "FrenchWardGoverningOfficer", id: seed.governingOfficerId },
      { table: "FrenchWardLoeNomination", id: seed.nominationId },
      { table: "FrenchWardLoeInvitation", id: seed.id },
      { table: "InstitutionalAccessRequest", id: seed.requestId },
      { table: "InstitutionalAccessGrant", id: seed.grantId },
    ]);
    const now = new Date();
    const session = await tx.session.findFirst({
      where: { id: sessionId, userId, status: "active", startedAt: { lte: now }, invalidatedAt: null,
        endedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (!session) throw new Error("LOE_RECOVERY_DENIED");
    await resolveLoeActorAuthorityWithClient({
      client: tx, action: "ISSUE_LOE_INVITATION", userId, sessionId, nominationId: seed.nominationId, now,
    });
    const active = { state: "ACTIVE" as const, effectiveAt: { lte: now }, revokedAt: null };
    const invitation = await tx.frenchWardLoeInvitation.findFirst({
      where: {
        id: seed.id, reference, nominationId: seed.nominationId, requestId: seed.requestId,
        grantId: seed.grantId, recipientUserId: seed.recipientUserId, issuedByUserId: userId,
        governingOfficerId: seed.governingOfficerId, status: "ISSUED", issuedAt: { lte: now },
        expiresAt: { gt: now }, revokedAt: null, consumedAt: null,
        nomination: { is: { state: "AUTHORIZED", acceptedSubmission: { is: null },
          member: { is: { ...active, binding: { is: { ...active, reference: bindingReference,
            instrument: { is: { reference: "KG-FWI-PA-2026-001", kind: "COOPERATION_FRAMEWORK",
              status: { in: ["EXECUTED", "ACTIVE"] } } },
          } } } },
        } },
      },
      select: { recipientEmail: true, credentialHash: true, declarationSnapshot: true, nomination: { select: { recipientEmail: true } } },
    });
    if (!invitation || invitation.nomination.recipientEmail !== invitation.recipientEmail) {
      throw new Error("LOE_RECOVERY_DENIED");
    }
    const declaration = invitation.declarationSnapshot;
    const manifestoPathway = declaration && typeof declaration === "object" && !Array.isArray(declaration) && "manifesto" in declaration;
    if (manifestoPathway) {
      const binding = parseManifestoBinding(declaration.manifesto);
      await assertManifestoIssuance(tx, {
        invitationId: seed.id, nominationId: seed.nominationId, requestId: seed.requestId,
        grantId: seed.grantId, recipientUserId: seed.recipientUserId,
      }, binding);
      await verifiedManifestoManuscript(tx, binding);
    }
    const grant = await tx.institutionalAccessGrant.findFirst({
      where: mapLoeExactGrantWhere({
        grantId: seed.grantId, requestId: seed.requestId,
        recipientUserId: seed.recipientUserId, email: invitation.recipientEmail, now,
      }),
      select: { id: true },
    });
    if (!grant) throw new Error("LOE_RECOVERY_DENIED");
    const delivered = await tx.frenchWardLoeEvent.findFirst({
      where: { invitationId: seed.id, kind: "INVITATION_DELIVERY", metadata: { path: ["status"], equals: "ACCEPTED" } },
      select: { id: true },
    });
    if (delivered) throw new Error("LOE_DELIVERY_ALREADY_ACCEPTED");

    const credential = deriveLoeInvitationCredential(seed.id);
    if (createHash("sha256").update(credential).digest("hex") !== invitation.credentialHash) {
      throw new Error("LOE_CREDENTIAL_UNRECOVERABLE");
    }
    return { reference, credential, invitationId: seed.id, nominationId: seed.nominationId,
      recipientEmail: invitation.recipientEmail, manifestoPathway: Boolean(manifestoPathway) };
  });
}
