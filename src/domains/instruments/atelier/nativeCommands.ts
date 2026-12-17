import type { PrismaClient } from "@axpt/source-authority-join";
import { getEdition, isEditableEdition, isIssued, serializable } from "./commands";
import { nativePayload, parseNativeBlocks, publicationDigest, readNativePayload } from "./nativeContent";

import { createInstrumentDraftVersionWithClient } from "../commands/createInstrumentDraftVersionWithClient";

export async function saveNativeDraft(client: PrismaClient, id: string, number: number, expectedRevision: number, mode: string, profile: string, input: string) {
  const blocks = parseNativeBlocks(input);
  if (mode !== "NATIVE" && mode !== "HYBRID") throw new Error("Invalid native representation");
  if (profile !== "EDITORIAL" && profile !== "FORMAL" && profile !== "DOCUMENTARY") throw new Error("Invalid presentation profile");
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error("Invalid draft revision");

  await client.$transaction(async tx => {
    const edition = await getEdition(tx, id, number);
    if (!edition || !isEditableEdition(edition) || edition.publication?.sealedAt ||
        (edition.publication?.revision ?? 0) !== expectedRevision) throw new Error("Draft changed. Reload and try again.");
    if (mode === "NATIVE" && edition.document) throw new Error("Select hybrid to retain the admitted document");
    if (blocks.some(block => block.type === "document") && (mode !== "HYBRID" || !edition.document)) {
      throw new Error("Admit the supporting PDF first, then use hybrid representation");
    }
    const payload = nativePayload.parse({
      format: 1, instrumentId: id, versionId: edition.version.id, edition: number,
      reference: edition.instrument.reference, title: edition.instrument.title, origin: edition.origin.displayName,
      blocks, mode,
      supportingDocument: mode === "HYBRID" && edition.document ? {
        evidenceId: edition.document.id, versionId: edition.version.id, sha256: edition.document.contentHash,
      } : null,
    });
    const data = { mode, profile, payload, digest: publicationDigest(payload) } as const;
    if (!expectedRevision) {
      await tx.instrumentNativePublication.create({ data: { ...data, versionId: edition.version.id } });
      return;
    }
    const updated = await tx.instrumentNativePublication.updateMany({
      where: { versionId: edition.version.id, revision: expectedRevision, sealedAt: null },
      data: { ...data, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new Error("Draft changed. Reload and try again.");
  }, serializable);
}



export async function prepareSubsequentEdition(client: PrismaClient, id: string, sourceNumber: number, actor: string, correlationId: string) {
  return client.$transaction(async tx => {
    const source = await getEdition(tx, id, sourceNumber);
    if (!source || !isIssued(source) || source.instrument.currentVersion !== sourceNumber) {
      throw new Error("The current issued edition is required");
    }
    const { draft } = await createInstrumentDraftVersionWithClient({
      client: tx,
      instrumentReference: source.instrument.reference,
      sourceVersionNumber: sourceNumber,
      createdByUserId: actor,
      correlationId,
    });
    if (source.publication) {
      const previous = readNativePayload(source.publication);
      const blocks = previous.blocks.filter(block => block.type !== "document");
      if (blocks.length) {
        const payload = nativePayload.parse({
          format: previous.format, instrumentId: id, versionId: draft.id, edition: draft.number,
          reference: source.instrument.reference, title: source.instrument.title, origin: source.origin.displayName,
          mode: previous.mode, blocks, supportingDocument: null,
        });
        await tx.instrumentNativePublication.create({ data: {
          versionId: draft.id, mode: previous.mode, profile: source.publication.profile,
          payload, digest: publicationDigest(payload),
        } });
      }
    }
    return draft.number;
  }, serializable);
}
