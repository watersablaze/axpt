export const maxFileBytes = 250 * 1024 * 1024;
export const maxGrantBytes = 2 * 1024 * 1024 * 1024;
export const maxGrantFiles = 100;
export const grantLifetimeMs = 7 * 24 * 60 * 60 * 1000;
export const uploadLifetimeMs = 30 * 60 * 1000;
export const formats: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  zip: "application/zip", mp4: "video/mp4", mov: "video/quicktime",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const credentialPattern = /^[a-f0-9]{64}$/;
const controls = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
export function parseFile(input: unknown) {
  if (!input || typeof input !== "object") throw Error("Invalid file");
  const x = input as Record<string, unknown>;
  if (typeof x.id !== "string" || !uuid.test(x.id) ||
      typeof x.name !== "string" || x.name.length > 180 || controls.test(x.name) || /[\\/]/.test(x.name) ||
      typeof x.size !== "number" || !Number.isSafeInteger(x.size) || x.size < 1 || x.size > maxFileBytes) throw Error("Invalid file");
  const extension = x.name.split(".").pop()?.toLowerCase() ?? "";
  if (!Object.hasOwn(formats, extension)) throw Error("Unsupported file");
  function optional(value: unknown, limit: number) {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || value.length > limit || controls.test(value.replace(/[\n\r\t]/g, ""))) throw Error("Invalid context");
    return value.trim() || null;
  }
  return { id: x.id, originalName: x.name, mediaType: formats[extension], byteLength: x.size,
    context: optional(x.context, 200), notes: optional(x.notes, 1000) };
}
export function hasSignature(mediaType: string, bytes: Uint8Array) {
  const b = bytes;
  const ascii = (start: number, end: number) => String.fromCharCode(...b.slice(start, end));
  if (mediaType === "application/pdf") return ascii(0, 5) === "%PDF-";
  if (mediaType === "image/jpeg") return b[0] === 255 && b[1] === 216 && b[2] === 255;
  if (mediaType === "image/png") return [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);
  if (mediaType === "video/mp4" || mediaType === "video/quicktime") return ["ftyp","moov","mdat","wide"].includes(ascii(4,8));
  return (mediaType === "application/zip" || mediaType.startsWith("application/vnd.openxmlformats-officedocument.")) &&
    ascii(0,2) === "PK" && ((b[2]===3 && b[3]===4) || (b[2]===5 && b[3]===6));
}
export function dropEnabled() { return process.env.FW_DOCUMENT_DROP_ENABLED === "true"; }

// Independent DOC-UX-01C construction stays fail-closed until SEC-DOC-01B
// supplies and qualifies atomic receipt registration and restricted retrieval.
// CIRG may change this literal only in the coordinated integration candidate.
export const administrativeContextLifetimeMs = 24 * 60 * 60 * 1000;
export function administrativeIntakeEnabled(): boolean {
  const securityIntegrationReady = false;
  return securityIntegrationReady && dropEnabled() && process.env.FW_DOCUMENT_ADMIN_INTAKE_ENABLED === "true";
}

// Independent reception flag; the French-Ward and administrative flags remain unchanged.
export type ReceptionScope = "FRENCH_WARD" | "AXPT_INSTITUTIONAL";
export const institutionReferencePattern = /^[A-Z0-9][A-Z0-9._:-]{0,95}$/;
export function institutionalDropEnabled() { return process.env.AXPT_INSTITUTIONAL_DROP_ENABLED === "true"; }
export function receptionEnabled(scope:ReceptionScope) {
  return scope==="FRENCH_WARD" ? dropEnabled() : scope==="AXPT_INSTITUTIONAL" && institutionalDropEnabled();
}
