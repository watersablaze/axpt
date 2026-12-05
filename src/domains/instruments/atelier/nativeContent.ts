import { createHash } from "node:crypto";
import { z } from "zod";

const text = z.string().trim().min(1).max(12000);
const label = text.max(191);
const column = z.array(label).min(1).max(8);
const table = z.object({
  type: z.literal("table"), caption: label, columns: column,
  rows: z.array(z.array(text).min(1).max(8)).min(1).max(100),
}).strict();
const block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("section"), text: label }).strict(),
  z.object({ type: z.literal("subsection"), text: label }).strict(),
  z.object({ type: z.literal("paragraph"), text }).strict(),
  z.object({ type: z.literal("byline"), text }).strict(),
  z.object({ type: z.literal("declaration"), text }).strict(),
  z.object({ type: z.literal("list"), ordered: z.boolean().default(false), items: z.array(text).min(1).max(100) }).strict(),
  table,
  z.object({ type: z.literal("pathway"), steps: z.array(z.object({ title: label, description: text }).strict()).min(1).max(30) }).strict(),
  z.object({ type: z.literal("document"), label }).strict(),
]);
export const nativeBlocks = z.array(block).min(1).max(200).superRefine((blocks, ctx) => {
  blocks.forEach((item, index) => {
    if (item.type === "table" && item.rows.some(row => row.length !== item.columns.length)) {
      ctx.addIssue({ code: "custom", path: [index, "rows"], message: "Each row must match the column count." });
    }
  });
});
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
