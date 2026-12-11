import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { getEdition, isEditableEdition, serializable } from "@/domains/instruments/atelier/commands";
import { bindEditionArtifact, proposedArtifact, verifyStoredArtifact } from "@/domains/instruments/studio-room/artifactBindings";
import { atelierEditionNumber } from "@/domains/instruments/atelier/paths";
import { requireAtelierOperator } from "../../operator";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAtelierOperator();
  const { id } = await params;
  const url = new URL(request.url);
  const number = atelierEditionNumber(url.searchParams.get("edition") ?? undefined);
  const headers = { "Cache-Control": "private, no-store" };
  if (!number || request.headers.get("origin") !== url.origin) return new Response(null, { status: 403, headers });
  try {
    const edition = await getEdition(prisma, id, number);
    if (!edition || !isEditableEdition(edition)) return new Response(null, { status: 404, headers });
    if (url.searchParams.get("operation") === "admit") {
      const item = proposedArtifact(edition.version.id, await request.json());
      await verifyStoredArtifact(item);
      await prisma.$transaction(async tx => {
        const current = await getEdition(tx, id, number);
        if (!current || current.version.id !== item.versionId || !isEditableEdition(current)) {
          throw new Error("Draft edition changed");
        }
        await bindEditionArtifact(tx, item);
      }, serializable);
      return new Response(null, { status: 204, headers });
    }
    const body = await request.json() as HandleUploadBody;
    if (body.type !== "blob.generate-client-token") return new Response(null, { status: 400, headers });
    const response = await handleUpload({
      request, body,
      onBeforeGenerateToken: async (path, payload) => {
        const item = proposedArtifact(edition.version.id, JSON.parse(payload ?? "null"));
        if (path !== item.storageKey) throw new Error("Invalid supporting file destination");
        return { allowedContentTypes: [item.mediaType], maximumSizeInBytes: item.byteLength,
          validUntil: Date.now() + 5 * 60 * 1000, addRandomSuffix: false, allowOverwrite: false };
      },
    });
    return Response.json(response, { headers });
  } catch {
    return new Response(null, { status: 422, headers });
  }
}
