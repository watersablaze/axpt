import { get } from "@vercel/blob";
import { maxEditionArtifactBytes, type EditionArtifact } from "./editionArtifact";

export async function readPrivateEditionArtifact(artifact: EditionArtifact) {
  const result = await get(artifact.storageKey, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200) throw new Error("Edition artifact unavailable");
  if (result.blob.contentType !== artifact.mediaType || result.blob.size !== artifact.byteLength ||
    artifact.byteLength > maxEditionArtifactBytes) {
    await result.stream.cancel();
    throw new Error("Edition artifact metadata mismatch");
  }
  const bytes = new Uint8Array(artifact.byteLength);
  const reader = result.stream.getReader();
  let offset = 0;
  try {
    for (;;) {
      const segment = await reader.read();
      if (segment.done) break;
      if (offset + segment.value.byteLength > bytes.length) {
        await reader.cancel();
        throw new Error("Edition artifact exceeds recorded size");
      }
      bytes.set(segment.value, offset);
      offset += segment.value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset !== bytes.length) throw new Error("Edition artifact is incomplete");
  return bytes;
}

