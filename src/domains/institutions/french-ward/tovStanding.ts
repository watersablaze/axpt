import { createHash } from "node:crypto";
import { prisma } from "@/infrastructure/db/prisma";
import type { Prisma } from "@axpt/source-authority-join";
import { TOV_PUBLICATION } from "./tovPublication";
import { requirePublicationDecision, requirePublicationExecutor } from "./publicationDecision";
import { atelierPrisma } from "@/domains/instruments/atelier/db";

export const tovRevision04 = {
  reference: "FW-TOV-2026-001",
  revision: 4,
  digest: "f03209d6eeeec1baed8689b318bae4896083c50629cfb34fbbc72e2f3a4bc101",
} as const;

export function exactTovRevision04() {
  return TOV_PUBLICATION.reference === tovRevision04.reference &&
    TOV_PUBLICATION.publicationRevision === tovRevision04.revision &&
    TOV_PUBLICATION.publicationHash === tovRevision04.digest &&
    createHash("sha256").update(TOV_PUBLICATION.html).digest("hex") === tovRevision04.digest;
}

export async function tovRevision04Available(client: Pick<Prisma.TransactionClient, "$queryRaw"> = prisma) {
  if (!exactTovRevision04()) return false;
  try {
    const [row] = await client.$queryRaw<{ withdrawn: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "SourcePublicationWithdrawal"
        WHERE "publicationReference" = ${tovRevision04.reference} AND "publicationRevision" = ${tovRevision04.revision}) AS withdrawn
    `;
    return row?.withdrawn === false;
  } catch {
    return false;
  }
}

export async function withdrawTovRevision04(executorId: string) {
  if (!exactTovRevision04()) throw new Error("TOV source identity changed");
  return atelierPrisma.$transaction(async tx => {
    await requirePublicationExecutor(tx, executorId);
    const decision = await requirePublicationDecision(tx, "WITHDRAW_TOV_REV04", tovRevision04.reference, tovRevision04.digest);
    if (decision.decisionByUserId === executorId) throw new Error("Separate administrative executor required");
    const count = await tx.$executeRaw`
      INSERT INTO "SourcePublicationWithdrawal" ("publicationReference", "publicationRevision", "publicationDigest",
        "decisionEvidenceReference", "decisionEvidenceDigest", "decisionByUserId", "withdrawnByUserId", reason)
      VALUES (${tovRevision04.reference}, ${tovRevision04.revision}, ${tovRevision04.digest},
        ${decision.evidenceReference}, ${decision.evidenceDigest}, ${decision.decisionByUserId}, ${executorId}, ${decision.reason})
      ON CONFLICT ("publicationReference", "publicationRevision") DO NOTHING
    `;
    if (!count) {
      const [existing] = await tx.$queryRaw<{ matched: boolean }[]>`
        SELECT ("decisionEvidenceReference" = ${decision.evidenceReference} AND
          "decisionEvidenceDigest" = ${decision.evidenceDigest} AND "decisionByUserId" = ${decision.decisionByUserId}
          AND reason = ${decision.reason}) AS matched FROM "SourcePublicationWithdrawal"
        WHERE "publicationReference" = ${tovRevision04.reference} AND "publicationRevision" = ${tovRevision04.revision}
      `;
      if (!existing?.matched) throw new Error("Conflicting withdrawal already recorded");
      return;
    }
    await tx.domainEvent.create({ data: {
      streamType: "SourcePublication", streamId: tovRevision04.reference, eventType: "SOURCE_PUBLICATION_WITHDRAWN",
      payload: { ...tovRevision04, ...decision, executorId },
    } });
  }, { isolationLevel: "Serializable" });
}
