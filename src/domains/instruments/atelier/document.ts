import { createHash } from "node:crypto";
import { BlobNotFoundError, get, list, put } from "@vercel/blob";

export const maxDocumentBytes = 900 * 1024;
export const digest = (bytes: ArrayBuffer) => createHash("sha256").update(Buffer.from(bytes)).digest("hex");
export const validPdf = (bytes: ArrayBuffer) =>
  bytes.byteLength <= maxDocumentBytes && bytes.byteLength >= 5 &&
  new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";

export function documentPath(versionId: string, hash: string) {
  return `instruments/editions/${versionId}/${hash}.pdf`;
}

export async function readDocument(path: string, hash: string) {
  try {
    const blob = await get(path, { access: "private", useCache: false });
    if (!blob || blob.statusCode !== 200) return null;
    if (blob.blob.contentType !== "application/pdf" || blob.blob.size > maxDocumentBytes) {
      await blob.stream.cancel();
      throw new Error("Invalid document metadata");
    }
    const bytes = await new Response(blob.stream).arrayBuffer();
    if (!validPdf(bytes) || digest(bytes) !== hash || bytes.byteLength !== blob.blob.size) {
      throw new Error("Document integrity check failed");
    }
    return bytes;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

export async function ensureDocument(path: string, hash: string, bytes: ArrayBuffer) {
  if (await readDocument(path, hash)) return;
  try {
    await put(path, bytes, {
      access: "private", contentType: "application/pdf", addRandomSuffix: false, allowOverwrite: false,
    });
  } catch (error) {
    if (await readDocument(path, hash)) return;
    throw error;
  }
  if (!(await readDocument(path, hash))) throw new Error("Document could not be verified");
}

export const documentHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Type": "application/pdf",
  "Content-Disposition": 'inline; filename="instrument-edition.pdf"',
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": "frame-ancestors 'self'",
};


export async function inspectDocumentBinding() {
  try {
    await list({ prefix: "instruments/editions/", limit: 1, abortSignal: AbortSignal.timeout(4000) });
    return true;
  } catch {
    return false;
  }
}
