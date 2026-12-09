import "server-only";
import { verifySupportingDocumentBytes } from "@/domains/instruments/representative-program/commercial-utility-pack/supporting-documents/verifySupportingDocumentBytes";

// Fixed server-owned association; never accept a locator from a request.
export const PROFILE_DOCUMENT = { reference: "FW-PROFILE-SD-001", version: 1, profileReference: "FW-PROFILE-2026-001", profileVersion: 3 } as const;
const STORE = "zjlswvetvtzvn453.private.blob.vercel-storage.com";
const MAX_BYTES = 20 * 1024 * 1024;
type Evidence = { kind: string; subject: string; purpose: string; audience: string; reference: string; sha256: string; effectiveAt: string; expiresAt: string; withdrawnAt: null };
export type Release = { reference: string; version: number; profileReference: string; profileVersion: number; audience: string; sha256: string; byteLength: number; fileUrl: string; holder: Evidence; approval: Evidence; admission: Evidence; release: Evidence };

function effective(value: unknown, kind: string, digest: string, now: number): value is Evidence {
  if (!value || typeof value !== "object") return false;
  const e = value as Evidence;
  return e.kind === kind && e.subject === "BOBBY_FRENCH" && e.purpose === "INSTITUTIONAL_DUE_DILIGENCE" && e.audience === "FULL_PROFILE_VIEW" && typeof e.reference === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(e.reference) && e.sha256 === digest &&
    typeof e.effectiveAt === "string" && typeof e.expiresAt === "string" &&
    Date.parse(e.effectiveAt) <= now && Date.parse(e.expiresAt) > now && e.withdrawnAt === null;
}

/** Configuration is a proposed admission projection, not an issuer or proof of approval.
 * No configuration is provisioned by this candidate. Default is unavailable. */
export function parseProfileDocumentRelease(raw: string | undefined, now = Date.now()): Release | null {
  try {
    if (!raw || raw.length > 16000 || !Number.isFinite(now)) return null;
    const d = JSON.parse(raw) as Release;
    if (!d || d.reference !== PROFILE_DOCUMENT.reference || d.version !== PROFILE_DOCUMENT.version ||
      d.profileReference !== PROFILE_DOCUMENT.profileReference || d.profileVersion !== PROFILE_DOCUMENT.profileVersion ||
      d.audience !== "FULL_PROFILE_VIEW" || typeof d.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(d.sha256) ||
      !Number.isSafeInteger(d.byteLength) || d.byteLength < 5 || d.byteLength > MAX_BYTES ||
      !effective(d.holder, "HOLDER_AUTHORIZATION", d.sha256, now) || !effective(d.approval, "INSTITUTIONAL_APPROVAL", d.sha256, now) || !effective(d.admission, "ARTIFACT_ADMISSION", d.sha256, now) || !effective(d.release, "DOCUMENT_RELEASE", d.sha256, now) ||
      new Set([d.holder.reference, d.approval.reference, d.admission.reference, d.release.reference]).size !== 4) return null;
    const expected = `https://${STORE}/fw/profile-supporting-documents/${d.reference}/v${d.version}/${d.sha256}.pdf`;
    if (d.fileUrl !== expected) return null;
    return d;
  } catch { return null; }
}

export function currentProfileDocumentRelease(): Release | null {
  return parseProfileDocumentRelease(process.env.FW_PROFILE_SUPPORTING_DOCUMENT_RELEASE);
}
export function profileDocumentAvailable(): boolean {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  return !!currentProfileDocumentRelease() && !!token && !token.includes("[SENSITIVE]");
}

/** Same private Blob transport pattern as CUP, without its shared byte cache. */
export async function readProfileDocument(d: Release, token: string | undefined, transport: typeof fetch = fetch): Promise<Uint8Array> {
  if (!token?.trim() || token.includes("[SENSITIVE]")) throw new Error("PROFILE_DOCUMENT_STORAGE_UNAVAILABLE");
  const checked = parseProfileDocumentRelease(JSON.stringify(d));
  if (!checked) throw new Error("PROFILE_DOCUMENT_RELEASE_INVALID");
  const response = await transport(checked.fileUrl, { headers: { Authorization: `Bearer ${token.trim()}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) throw new Error("PROFILE_DOCUMENT_READ_FAILED");
  const declared = response.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) !== checked.byteLength)) {
    await response.body.cancel(); throw new Error("PROFILE_DOCUMENT_LENGTH_INVALID");
  }
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > checked.byteLength) { await reader.cancel(); throw new Error("PROFILE_DOCUMENT_LENGTH_INVALID"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = Buffer.concat(chunks);
  verifySupportingDocumentBytes({ reference: checked.reference, version: checked.version, bytes, document: checked });
  return bytes;
}

/** Final authorization must serialize against grant revocation and commit the audit event. */
export async function retrieveProfileDocument(input: {
  authorize: () => Promise<string | null>;
  release: () => Promise<Release | null>;
  read: (d: Release) => Promise<Uint8Array>;
  finalize: (grantId: string, d: Release) => Promise<boolean>;
}): Promise<Uint8Array | null> {
  const grantId = await input.authorize(); if (!grantId) return null;
  const d = await input.release(); if (!d) return null;
  const bytes = await input.read(d);
  verifySupportingDocumentBytes({reference: d.reference, version: d.version, bytes, document: d});
  if (!await input.finalize(grantId, d)) return null;
  return bytes;
}
