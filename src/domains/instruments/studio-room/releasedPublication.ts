import { issuedStudioProfile04 } from "@/domains/institutions/french-ward/profileEdition04/studioPublication";
import { edition04 } from "@/domains/institutions/french-ward/profileEdition04/composition";
import { tovRevision04Available } from "@/domains/institutions/french-ward/tovStanding";
import { withSourceAuthorityJoinGraph } from "@/infrastructure/db/sourceAuthorityJoinGraph";
import { loadSourceAuthorityPresentationWithClient } from "../source-authority/presentation/loadSourceAuthorityPresentationWithClient";
import { TOV_PUBLICATION } from "@/domains/institutions/french-ward/tovPublication";
import { createHash } from "node:crypto";
import type { Principal } from "@/domains/auth/types";
import { prisma } from "@/infrastructure/db/prisma";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { projectFrenchWardInstitutionalProfile } from "@/domains/institutions/french-ward/projectFrenchWardInstitutionalProfile";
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

export function currentRoomProfile() {
  const profile = projectFrenchWardInstitutionalProfile();
  return profile.reference === "FW-PROFILE-2026-001" && profile.version === 3 && profile.status === "CURRENT" ? profile : null;
}

export async function resolveRoomProfile(digest: string, viewer?: Pick<Principal, "userId" | "email">): Promise<AuthorizedPublication | null> {
  const profile = currentRoomProfile();
  if (!profile || roomProjectionDigest(profile) !== digest) return null;
  if (viewer && !(await resolveInstitutionalAccessWithClient({
    client: prisma, identity: viewer, scope: "PROFILE_VIEW",
    action: "VIEW", resourceReference: profile.reference, resourceVersion: profile.version,
  })).allowed) return null;
  return { title: "French-Ward Institutional Profile", reference: profile.reference,
    edition: "3", readerPath: "/french-ward/profile" };
}


export async function resolveRoomProfile04(digest: string, viewer?: Pick<Principal, "userId" | "email">): Promise<AuthorizedPublication | null> {
  const publication = await issuedStudioProfile04();
  if (!publication || publication.digest !== digest) return null;
  if (viewer && !(await resolveInstitutionalAccessWithClient({
    client: prisma, identity: viewer, ...edition04.resource, action: "VIEW",
  })).allowed) return null;
  return { title: publication.title, reference: edition04.resource.resourceReference,
    edition: "4", readerPath: edition04.path };
}

export const tovReader = "/instruments/publications/fw-tov/revision-04";
export const tovResource = {
  scope: "SUPPORTING_DOCUMENT_VIEW", resourceReference: "institutional-publication:FW-TOV-2026-001", resourceVersion: 4,
} as const;

export function currentRoomTov() {
  return TOV_PUBLICATION.reference === "FW-TOV-2026-001" && TOV_PUBLICATION.publicationRevision === 4 &&
    TOV_PUBLICATION.publicationHash === "f03209d6eeeec1baed8689b318bae4896083c50629cfb34fbbc72e2f3a4bc101" &&
    createHash("sha256").update(TOV_PUBLICATION.html).digest("hex") === TOV_PUBLICATION.publicationHash
    ? TOV_PUBLICATION : null;
}

export async function resolveRoomTov(digest: string, viewer?: Pick<Principal, "userId" | "email">): Promise<AuthorizedPublication | null> {
  const source = currentRoomTov();
  if (!source || source.publicationHash !== digest || !await tovRevision04Available()) return null;
  if (viewer && !(await resolveInstitutionalAccessWithClient({
    client: prisma, identity: viewer, ...tovResource, action: "VIEW",
  })).allowed) return null;
  return { title: "Gold Supply & Transaction Overview", reference: source.reference,
    edition: "4", readerPath: tovReader };
}


export const bafoulaResource = {
  scope: "SOURCE_AUTHORITY_VIEW", resourceReference: "BAF-SAI-2026-001", resourceVersion: 1,
} as const;

export async function readInstitutionalBafoula(
  viewer?: Pick<Principal, "userId" | "email">,
  transaction?: Parameters<typeof loadSourceAuthorityPresentationWithClient>[0]["client"] &
    Pick<typeof prisma, "institutionalInstrument" | "institutionalAccessGrant">,
) {
  const client = transaction ?? prisma;
  if (viewer && !(await resolveInstitutionalAccessWithClient({
    client, identity: viewer, ...bafoulaResource, action: "VIEW",
  })).allowed) return null;
  const instrument = await client.institutionalInstrument.findUnique({
    where: { reference: bafoulaResource.resourceReference },
    select: { id: true, status: true, versions: { where: { number: 1, status: "ISSUED" }, select: { id: true, issuedAt: true } } },
  });
  const edition = instrument?.versions[0];
  if (instrument?.status !== "ISSUED" || !edition?.issuedAt) return null;
  const publication = await loadSourceAuthorityPresentationWithClient({
    client: transaction ?? withSourceAuthorityJoinGraph(prisma), instrumentReference: bafoulaResource.resourceReference, audience: "RECIPIENT",
  });
  if (publication.identity.instrumentId !== instrument.id || publication.identity.versionNumber !== 1) return null;
  return { versionId: edition.id, publication, digest: roomProjectionDigest(publication) };
}
