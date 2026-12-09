import { prisma } from "@/infrastructure/db/prisma";
import {
  governProfileDocumentRelease,
  parseProfileDocumentCommand,
  ProfileDocumentGovernanceDenied,
} from "@/domains/institutions/french-ward/governProfileDocumentRelease";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const MAX_COMMAND_BYTES = 1024;

async function readCommand(request: Request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_COMMAND_BYTES);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    return parseProfileDocumentCommand(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.search || request.headers.get("origin") !== url.origin ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return new Response(null, { status: 400, headers });
  }
  const command = await readCommand(request);
  if (!command) return new Response(null, { status: 400, headers });
  try {
    const result = await governProfileDocumentRelease(prisma, command);
    return Response.json({ changed: result.changed }, { headers });
  } catch (error) {
    return new Response(null, { status: error instanceof ProfileDocumentGovernanceDenied ? 403 : 503, headers });
  }
}
