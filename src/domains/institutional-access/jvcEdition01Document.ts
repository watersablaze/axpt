import { BlobNotFoundError, get, put } from "@vercel/blob";

const pathname = "jvc/edition-01/JVC-Partner-Review-Edition-01.pdf";
export const JVC_PDF_MAX_BYTES = 900 * 1024;

export async function readJvcPdf() {
  try {
    const blob = await get(pathname, { access: "private", useCache: false });
    if (!blob || blob.statusCode !== 200) return null;
    if (blob.blob.contentType !== "application/pdf" ||
        blob.blob.size < 5 || blob.blob.size > JVC_PDF_MAX_BYTES) {
      await blob.stream.cancel();
      throw new Error("Invalid JVC PDF metadata");
    }
    const bytes = await new Response(blob.stream).arrayBuffer();
    if (bytes.byteLength !== blob.blob.size || !hasPdfHeader(bytes)) {
      throw new Error("Invalid JVC PDF bytes");
    }
    return bytes;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

function hasPdfHeader(bytes: ArrayBuffer) {
  return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
}

export async function admitJvcPdf(file: File) {
  if (file.size < 5 || file.size > JVC_PDF_MAX_BYTES) return false;
  const bytes = await file.arrayBuffer();
  if (!hasPdfHeader(bytes)) return false;
  await put(pathname, bytes, {
    access: "private",
    contentType: "application/pdf",
    addRandomSuffix: false,
    allowOverwrite: false,
  });
  return true;
}
