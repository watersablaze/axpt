import { getPrincipal } from "@/domains/auth/getPrincipal";
import { preliminaryReviewPath, preliminaryReviewPattern } from "@/domains/instruments/atelier/paths";
import { viewPreliminaryReview } from "@/domains/instruments/atelier/preliminaryReview";
import { readPrivateEditionArtifact } from "@/domains/instruments/studio-room/artifactStorage";
import { respondEditionArtifact } from "@/domains/instruments/studio-room/editionArtifact";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function deny(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request, { params }: {
  params: Promise<{ grantId: string; artifactId: string }>;
}) {
  const actor = await getPrincipal();
  if (!actor?.userId || !actor.email) return deny(401);
  const { grantId, artifactId } = await params;
  if (!preliminaryReviewPattern.test(preliminaryReviewPath(grantId)) || !/^[a-z0-9]{20,32}$/.test(artifactId)) return deny(404);
  try {
    let recordAccess = false;
    return await respondEditionArtifact(request, async () => {
      const pin = await viewPreliminaryReview(grantId, actor, { id: artifactId, recordAccess });
      recordAccess = true;
      return pin?.artifact ?? null;
    }, readPrivateEditionArtifact);
  } catch {
    return deny(503);
  }
}
