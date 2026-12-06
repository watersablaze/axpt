import { createHash } from "node:crypto";
import { z } from "zod";

import { nativeBlocks, nativeLabel as label } from "./nativeBlocks";

export { nativeBlocks } from "./nativeBlocks";

const exactDocument = z.object({
  evidenceId: z.string().min(1), versionId: z.string().min(1), sha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export const nativePayload = z.object({
  format: z.literal(1), instrumentId: z.string().min(1), versionId: z.string().min(1),
  reference: label, edition: z.number().int().positive(), title: label, origin: label,
  mode: z.enum(["NATIVE", "HYBRID"]), blocks: nativeBlocks,
  supportingDocument: exactDocument.nullable(),
}).strict();
export type NativePayload = z.infer<typeof nativePayload>;

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    const fields = value as Record<string, unknown>;
    return "{" + Object.keys(fields).sort().map(key => JSON.stringify(key) + ":" + canonical(fields[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function publicationDigest(payload: NativePayload) {
  return createHash("sha256").update(canonical(payload), "utf8").digest("hex");
}

export function parseNativeBlocks(input: string) {
  if (Buffer.byteLength(input, "utf8") > 192 * 1024) throw new Error("Composition exceeds the size limit");
  return nativeBlocks.parse(JSON.parse(input));
}

export function readNativePayload(record: { payload: unknown; digest: string; versionId: string; mode: string }) {
  const payload = nativePayload.parse(record.payload);
  if (payload.mode !== record.mode || payload.versionId !== record.versionId ||
      publicationDigest(payload) !== record.digest) throw new Error("Native publication integrity check failed");
  return payload;
}

export function nativeDocumentMatches(payload: NativePayload, document?: { id: string; contentHash: string | null }) {
  if (payload.mode === "NATIVE") return !payload.supportingDocument && !document;
  return Boolean(document && payload.supportingDocument &&
    payload.supportingDocument.versionId === payload.versionId &&
    payload.supportingDocument.evidenceId === document.id &&
    payload.supportingDocument.sha256 === document.contentHash);
}
