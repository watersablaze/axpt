import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Prisma } from "@axpt/source-authority-join";
import { readNativePayload } from "../../../../instruments/atelier/nativeContent";

const manuscriptDigest = "d7f5a459b0bdc3b6c2eec0f0d84dfd7f70acc6f3153866fb20fce8aceec84088";
type Client = Pick<Prisma.TransactionClient, "instrumentNativePublication" | "frenchWardLoeEvent">;

export function parseManifestoBinding(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("ECN_PUBLICATION_UNAVAILABLE");
  const { reference, edition, versionId, digest } = value as Record<string, unknown>;
  if (typeof reference !== "string" || !reference.trim() || edition !== 1 ||
      typeof versionId !== "string" || !versionId.trim() || typeof digest !== "string" ||
      !/^[a-f0-9]{64}$/.test(digest)) throw Error("ECN_PUBLICATION_UNAVAILABLE");
  return { reference, edition, versionId, digest } as const;
}
export type ManifestoBinding = ReturnType<typeof parseManifestoBinding>;

export async function loadManifestoPublication(client: Client, binding: ManifestoBinding) {
  const publication = await client.instrumentNativePublication.findUnique({
    where: { versionId: binding.versionId },
    include: { version: { select: { number: true, status: true, issuedAt: true, instrument: { select: { id: true, reference: true } } } } },
  });
  if (!publication || publication.mode !== "NATIVE" || !publication.sealedAt ||
      publication.digest !== binding.digest || publication.version.status !== "ISSUED" ||
      publication.version.issuedAt?.getTime() !== publication.sealedAt.getTime() ||
      publication.version.number !== binding.edition || publication.version.instrument.reference !== binding.reference) {
    throw Error("ECN_PUBLICATION_UNAVAILABLE");
  }
  const payload = readNativePayload(publication);
  if (payload.reference !== binding.reference || payload.edition !== binding.edition ||
      payload.instrumentId !== publication.version.instrument.id) throw Error("ECN_PUBLICATION_UNAVAILABLE");
  return payload;
}

export async function verifiedManifestoManuscript(client: Client, binding: ManifestoBinding) {
  const payload = await loadManifestoPublication(client, binding);
  const path = process.env.ECN_MANIFESTO_EDITION_PATH;
  if (!path) throw Error("ECN_PUBLICATION_UNAVAILABLE");
  const bytes = await readFile(path);
  if (createHash("sha256").update(bytes).digest("hex") !== manuscriptDigest) throw Error("ECN_PUBLICATION_UNAVAILABLE");
  const raw = bytes.toString("utf8");
  const segments = raw.replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n+/, "").trim().split(/\n\n+/);
  const title = segments.shift()?.replace(/^# /, "");
  const blocks = segments.map(segment => {
    if (segment.startsWith("### ")) return { type: "subsection", text: segment.slice(4) };
    if (segment.startsWith("## ")) return { type: "section", text: segment.slice(3) };
    return { type: "paragraph", text: /^\*\*[^\n]+\*\*$/.test(segment) ? segment.slice(2, -2) : segment };
  });
  if (payload.title !== title || payload.blocks.length !== blocks.length ||
      payload.blocks.some((block, index) => !("text" in block) || block.type !== blocks[index].type ||
        block.text !== blocks[index].text)) throw Error("ECN_PUBLICATION_UNAVAILABLE");
  return raw;
}

type Reception = {
  invitationId: string; nominationId: string; requestId: string; grantId: string;
  recipientUserId: string; institutionPartyId: string;
};

export function validManifestoConfirmation(principles: unknown, confirmed: unknown) {
  return confirmed === true && Array.isArray(principles) && principles.length === 9 &&
    [...principles].sort((a, b) => a - b).every((value, index) => value === index + 1);
}

export async function assertManifestoIssuance(client: Client, lineage: Omit<Reception, "institutionPartyId">, binding: ManifestoBinding) {
  const issued = await client.frenchWardLoeEvent.findUnique({ where: { eventKey: "LOE_ISSUED:" + lineage.invitationId } });
  const metadata = issued?.metadata;
  if (!issued || issued.kind !== "ISSUED" || issued.invitationId !== lineage.invitationId ||
      issued.nominationId !== lineage.nominationId || !metadata || typeof metadata !== "object" ||
      Array.isArray(metadata) || metadata.requestId !== lineage.requestId || metadata.grantId !== lineage.grantId ||
      JSON.stringify(parseManifestoBinding(metadata.manifesto)) !== JSON.stringify(binding)) {
    throw Error("ECN_PUBLICATION_UNAVAILABLE");
  }
}

export async function readManifestoReception(client: Client, lineage: Reception, binding: ManifestoBinding) {
  await assertManifestoIssuance(client, lineage, binding);
  const key = "ECN_MANIFESTO_ACK:" + lineage.invitationId;
  const evidence = { ...lineage, ...binding, manuscriptDigest, principles: [1,2,3,4,5,6,7,8,9], confirmed: true };
  const event = await client.frenchWardLoeEvent.findUnique({ where: { eventKey: key } });
  if (event) {
    const saved = event.metadata;
    if (event.kind !== "ECN_MANIFESTO_ACKNOWLEDGED" || event.actorUserId !== lineage.recipientUserId ||
        event.invitationId !== lineage.invitationId || event.nominationId !== lineage.nominationId ||
        !saved || typeof saved !== "object" || Array.isArray(saved) ||
        Object.entries(evidence).some(([field, value]) => JSON.stringify(saved[field]) !== JSON.stringify(value))) {
      throw Error("ECN_ACKNOWLEDGEMENT_INVALID");
    }
  }
  return { key, evidence, acknowledged: Boolean(event) };
}
