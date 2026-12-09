import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { getEdition } from "@/domains/instruments/atelier/commands";
import { atelierEditionNumber } from "@/domains/instruments/atelier/paths";
import { listEditionArtifacts } from "@/domains/instruments/studio-room/artifactBindings";
import { readPrivateEditionArtifact } from "@/domains/instruments/studio-room/artifactStorage";
import { respondEditionArtifact } from "@/domains/instruments/studio-room/editionArtifact";
import { requireAtelierOperator } from "../../../operator";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; artifactId: string }> }) {
  const operator = await requireAtelierOperator();
  const { id, artifactId } = await params;
  const number = atelierEditionNumber(new URL(request.url).searchParams.get("edition") ?? undefined);
  try {
    return await respondEditionArtifact(request, async () => {
      if (!number || (await requireAtelierOperator()).userId !== operator.userId) return null;
      const edition = await getEdition(prisma, id, number);
      if (!edition) return null;
      return (await listEditionArtifacts(prisma, edition.version.id)).find(item => item.id === artifactId) ?? null;
    }, readPrivateEditionArtifact);
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
