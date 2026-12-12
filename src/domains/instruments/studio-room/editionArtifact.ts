import { createHash } from "node:crypto";

export const maxEditionArtifactBytes = 8 * 1024 * 1024;
export type EditionArtifactType = "application/pdf" | "image/jpeg" | "video/mp4";
export type EditionArtifact = Readonly<{
  id: string; versionId: string; storageKey: string; mediaType: EditionArtifactType; byteLength: number; sha256: string; label?: string;
}>;

export function editionArtifactStorageKey(versionId: string, sha256: string) {
  if (!/^[a-z0-9]{20,32}$/.test(versionId) || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error("Invalid artifact identity");
  return `instruments/edition-artifacts/${versionId}/${sha256}`;
}

function inspectMedia(bytes: Uint8Array): EditionArtifactType | null {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.subarray(0, 5).toString("ascii") === "%PDF-" &&
    /%%EOF\s*$/.test(data.subarray(-1024).toString("latin1"))) return "application/pdf";
  if (data.length >= 8 && data[0] === 255 && data[1] === 216 && data[2] === 255 &&
    data.at(-2) === 255 && data.at(-1) === 217) return "image/jpeg";

  let offset = 0;
  let metadata = false;
  let media = false;
  while (offset + 8 <= data.length) {
    const size = data.readUInt32BE(offset);
    const type = data.toString("ascii", offset + 4, offset + 8);
    if (size < 8 || offset + size > data.length) return null;
    if (offset === 0 && (type !== "ftyp" || size < 16)) return null;
    if (type === "moov" && size > 8) metadata = true;
    if (type === "mdat" && size > 8) media = true;
    offset += size;
  }
  return offset === data.length && metadata && media ? "video/mp4" : null;
}

export function verifyEditionArtifact(bytes: Uint8Array, record: EditionArtifact) {
  if (bytes.byteLength < 1 || bytes.byteLength > maxEditionArtifactBytes || bytes.byteLength !== record.byteLength ||
    inspectMedia(bytes) !== record.mediaType ||
    createHash("sha256").update(bytes).digest("hex") !== record.sha256 ||
    editionArtifactStorageKey(record.versionId, record.sha256) !== record.storageKey) {
    throw new Error("Edition artifact integrity verification failed");
  }
}

function mediaRange(input: string, size: number): [number, number] | null {
  const match = /^bytes=(\d{1,15})?-(\d{1,15})?$/.exec(input);
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const length = Number(match[2]);
    return length ? [Math.max(0, size - length), size - 1] : null;
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start < size && start <= end ? [start, end] : null;
}


/** Derive a safe download name from the admitted label. */
export function editionArtifactFilename(artifact: EditionArtifact) {
  const extension = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpeg",
    "video/mp4": ".mp4",
  }[artifact.mediaType];

  let name = (artifact.label || "Supporting-document")
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .trim()
    .replace(/^[. ]+|[. ]+$/g, "");

  if (!name) name = "Supporting-document";

  if (name.toLowerCase().endsWith(extension)) {
    name = name.slice(0, -extension.length);
  } else if (
    extension === ".jpeg" &&
    name.toLowerCase().endsWith(".jpg")
  ) {
    name = name.slice(0, -4);
  }

  name = name.slice(0, 150).replace(/[. ]+$/g, "");

  if (!name) name = "Supporting-document";

  return name + extension;
}

/** The caller binds authorize to the authenticated principal and exact sealed edition and artifact. */
export async function respondEditionArtifact(
  request: Request,
  authorize: () => Promise<EditionArtifact | null>,
  readPrivate: (artifact: EditionArtifact) => Promise<Uint8Array>,
) {
  const headers = new Headers({
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin", "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  });
  const artifact = await authorize();
  if (!artifact) return new Response(null, { status: 404, headers });
  const download = new URL(request.url).searchParams.get("download") === "1";
  const requested = download ? null : request.headers.get("Range");
  const range = requested && artifact.mediaType === "video/mp4" ? mediaRange(requested, artifact.byteLength) : null;
  if (requested && artifact.mediaType === "video/mp4" && !range) {
    headers.set("Content-Range", `bytes */${artifact.byteLength}`);
    return new Response(null, { status: 416, headers });
  }
  const bytes = await readPrivate(artifact);
  verifyEditionArtifact(bytes, artifact);
  const current = await authorize();
  if (!current || current.id !== artifact.id || current.versionId !== artifact.versionId || current.sha256 !== artifact.sha256) {
    return new Response(null, { status: 404, headers });
  }
  const [start, end] = range ?? [0, bytes.byteLength - 1];
  headers.set("Content-Type", artifact.mediaType);
  headers.set("Content-Length", String(end - start + 1));
  headers.set(
    "Content-Disposition",
    download
      ? 'attachment; filename="' + editionArtifactFilename(current) + '"'
      : "inline"
  );
  if (artifact.mediaType === "video/mp4") headers.set("Accept-Ranges", "bytes");
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${bytes.byteLength}`);
  const body = new Uint8Array(bytes.subarray(start, end + 1));
  return new Response(request.method === "HEAD" ? null : body, { status: range ? 206 : 200, headers });
}
