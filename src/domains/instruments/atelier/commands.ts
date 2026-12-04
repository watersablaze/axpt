import { Prisma, type PrismaClient } from "@prisma/client";
import { recordInstrumentEvidenceWithClient } from "../commands/recordInstrumentEvidenceWithClient";
import { recordInstrumentAuthorityWithClient } from "../commands/recordInstrumentAuthorityWithClient";
import { transitionInstrumentStateWithClient } from "../commands/transitionInstrumentStateWithClient";
import { INSTITUTIONAL_INSTRUMENT_STREAM_TYPE } from "../stream";
import { INSTRUMENT_EVENT_TYPE } from "../eventTypes";
import { digest, documentPath, ensureDocument, readDocument, validPdf } from "./document";

const originClass = "DOCUMENTARY_INSTRUMENT_ORIGIN";
const issuanceKey = "DOCUMENTARY_EDITION_ISSUANCE";

export const atelierWhere = {
  kind: "GENERAL",
  parties: { some: { role: "PRINCIPAL", authorityClass: originClass } },
} satisfies Prisma.InstitutionalInstrumentWhereInput;

export const documentEvidence = {
  evidenceType: "DOCUMENT",
  subjectType: "VERSION",
  title: "Admitted edition PDF",
} as const;

export const serializable = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

export async function createDocumentaryInstrument(client: PrismaClient, actor: string, reference: string, title: string, origin: string) {
  if (!/^[A-Z0-9][A-Z0-9-]{2,79}$/.test(reference) || !title || title.length > 191 || !origin || origin.length > 191) {
    throw new Error("Enter a valid reference, title, and institutional origin.");
  }
  return client.$transaction(async tx => {
    const instrument = await tx.institutionalInstrument.create({
      data: {
        reference, title, kind: "GENERAL", createdByUserId: actor,
        versions: { create: { number: 1, createdByUserId: actor } },
        parties: { create: { displayName: origin, role: "PRINCIPAL", authorityClass: originClass } },
      },
      include: { versions: true, parties: true },
    });
    await tx.domainEvent.createMany({ data: [
      { streamType: INSTITUTIONAL_INSTRUMENT_STREAM_TYPE, streamId: instrument.id, eventType: INSTRUMENT_EVENT_TYPE.INSTRUMENT_CREATED, payload: { reference, actorUserId: actor } },
      { streamType: INSTITUTIONAL_INSTRUMENT_STREAM_TYPE, streamId: instrument.id, eventType: INSTRUMENT_EVENT_TYPE.INSTRUMENT_VERSION_CREATED, payload: { versionId: instrument.versions[0].id, number: 1, actorUserId: actor } },
      { streamType: INSTITUTIONAL_INSTRUMENT_STREAM_TYPE, streamId: instrument.id, eventType: INSTRUMENT_EVENT_TYPE.INSTRUMENT_PARTY_BOUND, payload: { partyId: instrument.parties[0].id, actorUserId: actor } },
    ] });
    return instrument;
  });
}

export async function getEdition(client: Pick<PrismaClient, "institutionalInstrument" | "instrumentEvidence">, id: string, number: number) {
  const instrument = await client.institutionalInstrument.findFirst({
    where: { id, ...atelierWhere },
    include: {
      parties: { where: { role: "PRINCIPAL", authorityClass: originClass } },
      versions: { where: { number } },
    },
  });
  const version = instrument?.versions[0];
  const origin = instrument?.parties[0];
  if (!instrument || !version || !origin || instrument.parties.length !== 1) return null;
  const evidence = await client.instrumentEvidence.findMany({
    where: { instrumentId: id, subjectId: version.id, ...documentEvidence },
    select: { uri: true, contentHash: true },
    take: 2,
  });
  if (evidence.length > 1) throw new Error("Ambiguous documentary evidence");
  const document = evidence[0];
  if (document && (!document.contentHash || !/^[a-f0-9]{64}$/.test(document.contentHash) ||
    document.uri !== documentPath(version.id, document.contentHash))) throw new Error("Invalid documentary evidence");
  return { instrument, version, origin, document };
}

export async function admitEdition(client: PrismaClient, id: string, actor: string, bytes: ArrayBuffer) {
  if (!validPdf(bytes)) throw new Error("Invalid PDF");
  const edition = await getEdition(client, id, 1);
  if (!edition || edition.instrument.status !== "DRAFT" || edition.version.status !== "DRAFT") throw new Error("Draft required");
  const hash = digest(bytes);
  if (edition.document && edition.document.contentHash !== hash) throw new Error("Edition is immutable");
  const path = documentPath(edition.version.id, hash);
  await ensureDocument(path, hash, bytes);

  await client.$transaction(async tx => {
    const current = await getEdition(tx, id, 1);
    if (!current || current.instrument.status !== "DRAFT" || current.version.status !== "DRAFT") throw new Error("Draft required");
    if (current.document?.contentHash === hash) return;
    if (current.document) throw new Error("Edition is immutable");
    await recordInstrumentEvidenceWithClient({
      client: tx, instrumentReference: current.instrument.reference, ...documentEvidence,
      subjectId: current.version.id, uri: path, contentHash: hash, recordedByUserId: actor,
    });
  }, serializable);
}

export async function issueEdition(client: PrismaClient, id: string, actor: string, basis: string) {
  if (!basis || basis.length > 500) throw new Error("Institutional authorization reference required");
  const edition = await getEdition(client, id, 1);
  if (!edition?.document?.uri || !edition.document.contentHash ||
    !(await readDocument(edition.document.uri, edition.document.contentHash))) throw new Error("Admitted PDF required");

  await client.$transaction(async tx => {
    const current = await getEdition(tx, id, 1);
    if (!current || current.version.status !== "DRAFT" || current.instrument.status !== "DRAFT" ||
      current.document?.contentHash !== edition.document?.contentHash) throw new Error("Exact admitted draft required");
    const now = new Date();
    const authority = await recordInstrumentAuthorityWithClient({
      client: tx, instrumentReference: current.instrument.reference, authorityKey: issuanceKey,
      title: "Documentary edition issuance", authorityClass: "RESERVED", holderPartyId: current.origin.id,
      action: "ISSUE_DOCUMENTARY_EDITION", conditions: { basis, versionId: current.version.id }, actorUserId: actor,
      effectiveAt: now,
    });
    await transitionInstrumentStateWithClient({
      client: tx, instrumentReference: current.instrument.reference, expectedFromStatus: "DRAFT", toStatus: "ISSUED",
      actorUserId: actor, authorityId: authority.authority.id, reason: basis, occurredAt: now,
    });
    await tx.instrumentVersion.update({ where: { id: current.version.id }, data: { status: "ISSUED", issuedAt: now } });
    await tx.domainEvent.create({ data: {
      streamType: INSTITUTIONAL_INSTRUMENT_STREAM_TYPE, streamId: id, eventType: INSTRUMENT_EVENT_TYPE.INSTRUMENT_VERSION_ISSUED,
      payload: { versionId: current.version.id, actorUserId: actor, authorityId: authority.authority.id },
      occurredAt: now,
    } });
  }, serializable);
}

export function editionResource(id: string, number: number) {
  return { scope: "SUPPORTING_DOCUMENT_VIEW", resourceReference: `institutional-instrument:${id}`, resourceVersion: number } as const;
}

export function isIssued(edition: NonNullable<Awaited<ReturnType<typeof getEdition>>>) {
  return edition.instrument.status === "ISSUED" && edition.version.status === "ISSUED" &&
    Boolean(edition.version.issuedAt && edition.document);
}
