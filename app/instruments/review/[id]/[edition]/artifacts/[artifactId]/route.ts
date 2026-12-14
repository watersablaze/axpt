import { readPrivateEditionArtifact } from "@/domains/instruments/studio-room/artifactStorage";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { editionResource, getEdition, isIssued } from "@/domains/instruments/atelier/commands";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { atelierRecipient, atelierRecipientPattern } from "@/domains/instruments/atelier/paths";
import { respondEditionArtifact, type EditionArtifact } from "@/domains/instruments/studio-room/editionArtifact";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function deny(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request, { params }: {
  params: Promise<{ id: string; edition: string; artifactId: string }>;
}) {
  const actor = await getPrincipal();
  if (!actor?.userId || !actor.email) return deny(401);
  const { id, edition, artifactId } = await params;
  const number = Number(edition);
  if (edition !== String(number) || !atelierRecipientPattern.test(atelierRecipient(id, number)) ||
    !/^[a-z0-9]{20,32}$/.test(artifactId)) return deny(404);
  const query = { client: prisma, identity: actor, ...editionResource(id, number), action: "VIEW" } as const;
  let grantId: string | undefined;
  try {
    return await respondEditionArtifact(request, async () => {
      const access = await resolveInstitutionalAccessWithClient({ ...query, grantId });
      if (!access.allowed) return null;
      grantId = access.grant.id;
      const current = await getEdition(prisma, id, number);
      if (!current || (current.instrument.reference === "FW-PROFILE-2026-001" && number === 4) ||
          !isIssued(current) || !current.version.issuedAt) return null;
      const [record] = await prisma.$queryRaw<EditionArtifact[]>`
        SELECT id, "versionId", "storageKey", "mediaType", "byteLength", sha256, label
        FROM "InstrumentEditionArtifact" WHERE id = ${artifactId}
          AND "versionId" = ${current.version.id} AND "sealedAt" = ${current.version.issuedAt}
      `;
      return record ?? null;
    }, readPrivateEditionArtifact);
  } catch {
    return deny(503);
  }
}
