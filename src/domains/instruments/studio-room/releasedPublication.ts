import { createHash } from "node:crypto";
import type { Principal } from "@/domains/auth/types";
import { prisma } from "@/infrastructure/db/prisma";
import { withSourceAuthorityJoinGraph } from "@/infrastructure/db/sourceAuthorityJoinGraph";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { projectFrenchWardInstitutionalProfile } from "@/domains/institutions/french-ward/projectFrenchWardInstitutionalProfile";
import { loadRepresentativeCommercialPaper } from "../representative-program/commercial-utility-pack/commercial-papers/loadRepresentativeCommercialPaper";
import { loadRepresentativeSupportingDocumentWithClient } from "../representative-program/commercial-utility-pack/supporting-documents/loadRepresentativeSupportingDocumentWithClient";
import { loadRepresentativeCommercialUtilityPackInstitutionalResourceWithClient } from "../representative-program/commercial-utility-pack/application/loadRepresentativeCommercialUtilityPackInstitutionalResourceWithClient";
import { resolveRepresentativeCommercialUtilityPackConsumptionWithClient } from "../representative-program/commercial-utility-pack/application/resolveRepresentativeCommercialUtilityPackConsumptionWithClient";
import type { AuthorizedPublication } from "./projectRoomLibrary";

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object") return Object.fromEntries(
    Object.entries(value).sort(([left], [right]) => left < right ? -1 : left === right ? 0 : 1)
      .map(([key, item]) => [key, stable(item)]),
  );
  return value;
}

export const roomProjectionDigest = (value: unknown) => createHash("sha256")
  .update(JSON.stringify(stable(value))).digest("hex");

const supportingReferences = new Set(["FW-BAF-TRUST-2026-001", "FW-BAF-RESELLER-2026-001", "FW-BAF-SCREENING-2026-001"]);

export async function resolveRoomRelease(
  releaseId: string,
  digest: string,
  viewer: Pick<Principal, "userId" | "email">,
): Promise<AuthorizedPublication | null> {
  const release = await prisma.commercialUtilityPackResourceRelease.findFirst({
    where: { id: releaseId, state: "RELEASED", canView: true },
    select: { resourceId: true, module: true, resourceType: true },
  });
  if (!release) return null;
  if (release.resourceId === "FW-PROFILE-2026-001" && release.module === "REPRESENTATION" &&
      release.resourceType === "STRUCTURED_CONTENT") {
    const profile = projectFrenchWardInstitutionalProfile();
    if (profile.reference !== release.resourceId || profile.version !== 3 || profile.status !== "CURRENT" ||
        roomProjectionDigest(profile) !== digest) return null;
    const access = await resolveInstitutionalAccessWithClient({
      client: prisma, identity: viewer, scope: "PROFILE_VIEW",
      action: "VIEW", resourceReference: profile.reference, resourceVersion: profile.version,
    });
    return access.allowed ? { title: "French-Ward Institutional Profile", reference: profile.reference,
      edition: "3", readerPath: "/french-ward/profile" } : null;
  }

  const input = { client: prisma, userId: viewer.userId, resourceReleaseId: releaseId };
  const access = await resolveRepresentativeCommercialUtilityPackConsumptionWithClient({ ...input, action: "VIEW" });
  if (!access.allowed) return null;
  const readerPath = "/representative/resources/" + releaseId;
  if (supportingReferences.has(release.resourceId)) {
    const result = await loadRepresentativeSupportingDocumentWithClient(input);
    const paper = result?.publication;
    return paper?.sha256 === digest ? { title: paper.title, reference: paper.reference,
      edition: String(paper.version), readerPath } : null;
  }
  if (release.resourceId === "FW-TOV-2026-001") {
    const paper = await loadRepresentativeCommercialPaper(input);
    return paper?.publicationRevision === 4 && paper.publicationHash === digest
      ? { title: paper.title, reference: paper.reference, edition: "4", readerPath } : null;
  }
  if (release.resourceType !== "INSTITUTIONAL_INSTRUMENT") return null;
  const resource = await loadRepresentativeCommercialUtilityPackInstitutionalResourceWithClient({
    ...input, client: withSourceAuthorityJoinGraph(prisma),
  });
  if (resource?.kind !== "SOURCE_AUTHORITY") return null;
  const presentation = resource.presentation;
  const identity = presentation.identity;
  return presentation.audience === "REPRESENTATIVE" && identity.instrumentReference === "BAF-SAI-2026-001" &&
    identity.versionNumber === 1 && roomProjectionDigest(presentation) === digest
    ? { title: "Bafoula Source Authority", reference: identity.instrumentReference, edition: "1",
      readerPath: readerPath + "/institutional" } : null;
}
