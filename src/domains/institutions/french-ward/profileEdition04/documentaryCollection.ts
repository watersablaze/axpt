import { tovRevision04, tovRevision04Available } from "../tovStanding";
import { tovReader, tovResource } from "@/domains/instruments/studio-room/releasedPublication";
import { getEdition, isIssued, editionResource } from "@/domains/instruments/atelier/commands";
import { atelierRecipient } from "@/domains/instruments/atelier/paths";
import { bafoulaResource, readInstitutionalBafoula } from "@/domains/instruments/studio-room/releasedPublication";
import { listEditionArtifacts } from "@/domains/instruments/studio-room/artifactBindings";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import type { Principal } from "@/domains/auth/types";
import type { Prisma } from "@axpt/source-authority-join";
import { domains, edition04 } from "./composition";

export const documentaryCatalog = [
  { reference: "FW-TOV-2026-001", version: 4, kind: "TOV_REVISION", title: "Gold Supply & Transaction Overview" },
  { reference: "BAF-SAI-2026-001", version: 1, kind: "SOURCE_PROJECTION", title: "Bafoula Source Authority" },
  { reference: "FW-BAF-TRUST-2026-001", version: 1, kind: "STUDIO_EDITION", title: "Declaration of Trust",
    digest: "c3bd9ee3eb60a3ce049b780eba8f55492ae4cf92e71597b9e74775271a415089" },
  { reference: "FW-BAF-RESELLER-2026-001", version: 1, kind: "STUDIO_EDITION", title: "Reseller Agreement",
    digest: "3f3021ae8e6af6052a18a9579ae5e54948f1a1af4a2ceec68d3e7378f90077eb" },
  { reference: "FW-AOI-2024-001", version: 1, kind: "STUDIO_EDITION", title: "Certified Articles of Incorporation",
    digest: "db7333e1e970588a0b215cc9f0b578f4c3a81d36263ffbd851a4c81294520bf6" },
  { reference: "FW-KG-PA-DOC-2026-001", version: 1, kind: "STUDIO_EDITION", title: "Komaas Partnership Agreement",
    digest: "f0bbdd3251888f3a5ff825429113dd8a71a8dc987b04921199f04eb482130bb9" },
] as const;

export const documentaryContexts = [
  { key: "desk", title: "Document Desk only" },
  ...domains.filter(domain => domain.id !== "desk").flatMap(domain => [
    { key: `domain:${domain.id}`, title: domain.title },
    ...domain.subjects.map(subject => ({ key: `domain:${domain.id}:${subject.id}`, title: `${domain.title} · ${subject.title}` })),
  ]),
];

type Entry = (typeof documentaryCatalog)[number];
type Viewer = Pick<Principal, "email" | "userId">;
type Binding = {
  digest: string;
  versionId: string | null;
  href: string;
  resource: ReturnType<typeof editionResource> | typeof bafoulaResource | typeof tovResource;
};
export type Association = {
  id: string;
  contextKey: string;
  publicationKind: Entry["kind"];
  publicationReference: string;
  publicationVersion: number;
  publicationDigest: string;
  instrumentVersionId: string | null;
  position: number;
  rowRevision: number;
  removedAt: Date | null;
};

export async function resolveDocumentaryBinding(client: Prisma.TransactionClient, entry: Entry): Promise<Binding | null> {
  if (entry.kind === "TOV_REVISION") return await tovRevision04Available(client)
    ? { digest: tovRevision04.digest, versionId: null, href: tovReader, resource: tovResource } : null;
  if (entry.kind === "SOURCE_PROJECTION") {
    const source = await readInstitutionalBafoula(undefined, client);
    return source && {
      digest: source.digest, versionId: source.versionId,
      href: "/instruments/publications/bafoula/" + source.digest, resource: bafoulaResource,
    };
  }

  const instrument = await client.institutionalInstrument.findUnique({
    where: { reference: entry.reference }, select: { id: true },
  });
  if (!instrument) return null;
  const edition = await getEdition(client, instrument.id, entry.version);
  if (!edition || !isIssued(edition)) return null;

  const primary = edition.document?.contentHash;
  const artifacts = (await listEditionArtifacts(client, edition.version.id))
    .filter(item => item.mediaType === "application/pdf" && item.sealedAt?.getTime() === edition.version.issuedAt?.getTime());
  const digest = entry.digest;
  const artifact = primary === digest ? null : artifacts.find(item => item.sha256 === digest);
  if (primary !== digest && !artifact) return null;
  const path = atelierRecipient(instrument.id, entry.version);
  return {
    digest, versionId: edition.version.id, resource: editionResource(instrument.id, entry.version),
    href: artifact ? `${path}/artifacts/${artifact.id}?mode=inline` : `${path}/pdf`,
  };
}

export function readAssociations(client: Prisma.TransactionClient, includeRemoved = false) {
  return client.$queryRaw<Association[]>`
    SELECT * FROM "ProfileDocumentAssociation"
    WHERE "profileReference" = 'FW-PROFILE-2026-001' AND "profileEdition" = 4
      AND (${includeRemoved} OR "removedAt" IS NULL)
    ORDER BY "position", id
  `;
}

export async function projectDocumentaryCollection(client: Prisma.TransactionClient, viewer: Viewer) {
  const access = await resolveInstitutionalAccessWithClient({
    client, identity: viewer, ...edition04.resource, action: "VIEW",
  });
  if (!access.allowed) return [];

  const rows = await readAssociations(client);
  const documents = await Promise.all(documentaryCatalog.map(async entry => {
    const placements = rows.filter(row => row.publicationKind === entry.kind &&
      row.publicationReference === entry.reference && row.publicationVersion === entry.version);
    if (!placements.length) return null;
    const binding = await resolveDocumentaryBinding(client, entry);
    if (!binding) return null;
    const matching = placements.filter(row => row.publicationDigest === binding.digest &&
      row.instrumentVersionId === binding.versionId);
    if (!matching.length) return null;
    const allowed = await resolveInstitutionalAccessWithClient({
      client, identity: viewer, ...binding.resource, action: "VIEW",
    });
    return allowed.allowed ? {
      reference: entry.reference, version: entry.version, title: entry.title, href: binding.href,
      contexts: matching.map(row => row.contextKey), position: matching[0].position,
    } : null;
  }));
  return documents.flatMap(item => item ? [item] : []).sort((a, b) => a.position - b.position || a.reference.localeCompare(b.reference));
}
