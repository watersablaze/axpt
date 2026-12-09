import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@axpt/source-authority-join";
import { editionArtifactStorageKey, maxEditionArtifactBytes, verifyEditionArtifact, type EditionArtifact, type EditionArtifactType } from "./editionArtifact";
import { readPrivateEditionArtifact } from "./artifactStorage";

export type ArtifactBinding = EditionArtifact & { label: string; sealedAt: Date | null };
type Reader = Pick<Prisma.TransactionClient, "$queryRaw">;

export function listEditionArtifacts(db: Reader, versionId: string) {
  return db.$queryRaw<ArtifactBinding[]>`
    SELECT id, "versionId", "storageKey", "mediaType", "byteLength", sha256, label, "sealedAt"
    FROM "InstrumentEditionArtifact" WHERE "versionId" = ${versionId} ORDER BY sha256
  `;
}

export function artifactApprovalDigest(artifacts: readonly ArtifactBinding[]) {
  if (artifacts.length === 0) return "";
  return createHash("sha256").update(JSON.stringify(artifacts.map(item =>
    [item.id, item.versionId, item.sha256, item.mediaType, item.byteLength, item.label],
  ))).digest("hex");
}

export function proposedArtifact(versionId: string, input: unknown): ArtifactBinding {
  const value = input as Partial<{ sha256: string; mediaType: EditionArtifactType; byteLength: number; label: string }> | null;
  if (!value || typeof value.sha256 !== "string" || typeof value.label !== "string" ||
    !value.label.trim() || value.label.trim().length > 191 ||
    (value.mediaType !== "application/pdf" && value.mediaType !== "image/jpeg" && value.mediaType !== "video/mp4") ||
    typeof value.byteLength !== "number" || !Number.isSafeInteger(value.byteLength) ||
    value.byteLength < 1 || value.byteLength > maxEditionArtifactBytes) throw new Error("Invalid supporting file");
  return {
    id: randomBytes(12).toString("hex"), versionId, storageKey: editionArtifactStorageKey(versionId, value.sha256),
    sha256: value.sha256, label: value.label.trim(), byteLength: value.byteLength, mediaType: value.mediaType, sealedAt: null,
  };
}

export async function verifyStoredArtifact(artifact: EditionArtifact) {
  verifyEditionArtifact(await readPrivateEditionArtifact(artifact), artifact);
}

export async function bindEditionArtifact(tx: Prisma.TransactionClient, item: ArtifactBinding) {
  await tx.$executeRaw`
    INSERT INTO "InstrumentEditionArtifact" (id, "versionId", label, "mediaType", "byteLength", sha256, "storageKey")
    VALUES (${item.id}, ${item.versionId}, ${item.label}, ${item.mediaType}, ${item.byteLength}, ${item.sha256}, ${item.storageKey})
    ON CONFLICT ("versionId", sha256) DO NOTHING
  `;
  const admitted = (await listEditionArtifacts(tx, item.versionId)).find(record => record.sha256 === item.sha256);
  if (!admitted || admitted.label !== item.label || admitted.mediaType !== item.mediaType || admitted.byteLength !== item.byteLength) {
    throw new Error("An existing binding differs");
  }
}
