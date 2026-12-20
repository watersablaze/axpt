import { z } from "zod";
import type { NativePayload } from "@/domains/instruments/atelier/nativeContent";

// Only in-progress editor state is accepted here. Empty fields are intentional:
// canonical save still uses nativeBlocks and the server revision guard.
const text = z.string().max(192 * 1024);
const block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("section"), text }).strict(),
  z.object({ type: z.literal("subsection"), text }).strict(),
  z.object({ type: z.literal("paragraph"), text }).strict(),
  z.object({ type: z.literal("byline"), text, subtitle: text.optional() }).strict(),
  z.object({ type: z.literal("declaration"), text }).strict(),
  z.object({ type: z.literal("list"), ordered: z.boolean(), items: z.array(text).max(2000) }).strict(),
  z.object({ type: z.literal("table"), caption: text, columns: z.array(text).max(8), rows: z.array(z.array(text).max(8)).max(100) }).strict(),
  z.object({ type: z.literal("pathway"), steps: z.array(z.object({ title: text, description: text }).strict()).max(30) }).strict(),
  z.object({ type: z.literal("document"), label: text }).strict(),
]);
const recoverySchema = z.object({
  revision: z.number().int().nonnegative(),
  entries: z.array(z.object({ id: z.number().int().nonnegative(), block }).strict()).max(200),
  editing: z.number().int().nonnegative().optional(),
  mode: z.enum(["NATIVE", "HYBRID"]),
  profile: z.enum(["EDITORIAL", "FORMAL", "DOCUMENTARY"]),
  bulk: text, advanced: text,
}).strict().refine(value => new Set(value.entries.map(entry => entry.id)).size === value.entries.length &&
  (value.editing === undefined || value.entries.some(entry => entry.id === value.editing)));
export type Recovery = z.infer<typeof recoverySchema>;
export type RecoveryBinding = { slot: string; key: string; revision: number };
export type Entry = { id: number; block: NativePayload["blocks"][number] };

const maxBytes = 1024 * 1024;
const ttl = 12 * 60 * 60 * 1000;
const encode = (bytes: Uint8Array) => {
  let value = "";
  for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
};
const decode = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));
const aad = (binding: RecoveryBinding) => new TextEncoder().encode(JSON.stringify(["atelier-recovery-v1", binding.slot, binding.revision]));
async function key(binding: RecoveryBinding) {
  return crypto.subtle.importKey("raw", decode(binding.key), "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function sealRecovery(binding: RecoveryBinding, draft: Recovery, now = Date.now()) {
  const parsed = recoverySchema.parse(draft);
  if (parsed.revision !== binding.revision) throw new Error("Recovery revision mismatch");
  const bytes = new TextEncoder().encode(JSON.stringify({ expires: now + ttl, draft: parsed }));
  if (bytes.length > maxBytes) throw new Error("Recovery exceeds size limit");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(binding) }, await key(binding), bytes);
  return JSON.stringify({ revision: binding.revision, iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)) });
}

export async function openRecovery(binding: RecoveryBinding, stored: string, now = Date.now()): Promise<Recovery> {
  if (stored.length > maxBytes * 2) throw new Error("Recovery exceeds size limit");
  const envelope = z.object({ revision: z.number().int(), iv: z.string().length(16), ciphertext: z.string() }).strict().parse(JSON.parse(stored));
  if (envelope.revision !== binding.revision) throw new Error("Recovery revision mismatch");
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(envelope.iv), additionalData: aad(binding) }, await key(binding), decode(envelope.ciphertext));
  const parsed = z.object({ expires: z.number(), draft: recoverySchema }).strict().parse(JSON.parse(new TextDecoder().decode(bytes)));
  if (parsed.expires <= now || parsed.draft.revision !== binding.revision) throw new Error("Recovery expired or stale");
  return parsed.draft;
}

export function outlineFor(entries: Entry[]) {
  let section: number | undefined, subsection: number | undefined;
  return entries.map(entry => {
    if (entry.block.type === "section") { section = undefined; subsection = undefined; }
    if (entry.block.type === "subsection") subsection = undefined;
    const ancestors = [section, subsection].filter((id): id is number => id !== undefined);
    if (entry.block.type === "section") section = entry.id;
    if (entry.block.type === "subsection") subsection = entry.id;
    return { ...entry, ancestors };
  });
}
export function headingIds(entries: Entry[]) {
  return entries.filter(entry => entry.block.type === "section" || entry.block.type === "subsection").map(entry => entry.id);
}
