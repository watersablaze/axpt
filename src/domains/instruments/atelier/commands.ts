import { expectedProfile04Digest, profile04CompositionDigest, profile04Edition, profile04Reference } from "@/domains/institutions/french-ward/profileEdition04/issuedIdentity";
import { requirePublicationDecision, requirePublicationExecutor } from "@/domains/institutions/french-ward/publicationDecision";
import { standingScoBaselineDigest, standingScoNativeEdition } from "@/domains/institutions/french-ward/standingScoNativeEdition";
import { artifactApprovalDigest, listEditionArtifacts, verifyStoredArtifact } from "../studio-room/artifactBindings";
import { nativeDocumentMatches, nativePayload, publicationDigest, readNativePayload, type NativePayload } from "./nativeContent";
import type { Prisma, PrismaClient } from "@axpt/source-authority-join";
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

export const serializable = { isolationLevel: "Serializable" as const };

export async function createDocumentaryInstrument(client: PrismaClient, actor: string, reference: string, title: string, origin: string, nativeBlocks?: NativePayload["blocks"]) {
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
    if (nativeBlocks) {
      const versionId = instrument.versions[0].id;
      const payload = nativePayload.parse({
        format: 1, instrumentId: instrument.id, versionId, edition: 1,
        reference, title, origin, blocks: nativeBlocks, mode: "NATIVE", supportingDocument: null,
      });
      await tx.instrumentNativePublication.create({
        data: { versionId, mode: "NATIVE", profile: "FORMAL", payload, digest: publicationDigest(payload) },
      });
    }
    return instrument;
  });
}

export async function getEdition(client: Pick<PrismaClient, "institutionalInstrument" | "instrumentEvidence">, id: string, number: number) {
  const instrument = await client.institutionalInstrument.findFirst({
    where: { id, ...atelierWhere },
    include: {
      parties: { where: { role: "PRINCIPAL", authorityClass: originClass } },
      versions: { where: { number }, include: { nativePublication: true } },
    },
  });
  const version = instrument?.versions[0];
  const origin = instrument?.parties[0];
  if (!instrument || !version || !origin || instrument.parties.length !== 1) return null;
  const evidence = await client.instrumentEvidence.findMany({
    where: { instrumentId: id, subjectId: version.id, ...documentEvidence },
    select: { id: true, uri: true, contentHash: true },
    take: 2,
  });
  if (evidence.length > 1) throw new Error("Ambiguous documentary evidence");
  const document = evidence[0];
  if (document && (!document.contentHash || !/^[a-f0-9]{64}$/.test(document.contentHash) ||
    document.uri !== documentPath(version.id, document.contentHash))) throw new Error("Invalid documentary evidence");
  return { instrument, version, origin, document, publication: version.nativePublication };
}

export async function admitEdition(client: PrismaClient, id: string, number: number, actor: string, bytes: ArrayBuffer) {
  if (!validPdf(bytes)) throw new Error("Invalid PDF");
  const edition = await getEdition(client, id, number);
  if (!edition || !isEditableEdition(edition)) throw new Error("Draft required");
  const hash = digest(bytes);
  if (edition.publication?.mode === "NATIVE") throw new Error("Native editions do not admit a PDF");
  if (edition.document && edition.document.contentHash !== hash) throw new Error("Edition is immutable");
  const path = documentPath(edition.version.id, hash);
  await ensureDocument(path, hash, bytes);

  await client.$transaction(async tx => {
    const current = await getEdition(tx, id, number);
    if (!current || !isEditableEdition(current)) throw new Error("Draft required");
    if (current.publication?.mode === "NATIVE") throw new Error("Native editions do not admit a PDF");
    if (current.document?.contentHash === hash) return;
    if (current.document) throw new Error("Edition is immutable");
    await recordInstrumentEvidenceWithClient({
      client: tx, instrumentReference: current.instrument.reference, ...documentEvidence,
      subjectId: current.version.id, uri: path, contentHash: hash, recordedByUserId: actor,
    });
  }, serializable);
}

export async function issueEdition(client: PrismaClient, id: string, number: number, actor: string, basis: string, approvedDigest: string, approvedRevision: number, approvedDocumentHash: string, approvedArtifacts = "") {
  if (!basis || basis.length > 500) throw new Error("Institutional authorization reference required");
  const edition = await getEdition(client, id, number);
  if (!edition || !isEditableEdition(edition) || !readyToIssue(edition)) throw new Error("Edition content is incomplete");
  if (edition.document && (!edition.document.uri || !edition.document.contentHash ||
    !(await readDocument(edition.document.uri, edition.document.contentHash)))) throw new Error("Admitted PDF is unavailable");

  const artifacts = await listEditionArtifacts(client, edition.version.id);
  if (artifactApprovalDigest(artifacts) !== approvedArtifacts) throw new Error("Review the exact supporting files");
  for (const artifact of artifacts) await verifyStoredArtifact(artifact);

  await client.$transaction(async tx => {
    const current = await getEdition(tx, id, number);
    if (!current || !isEditableEdition(current) ||
      current.instrument.currentVersion !== edition.instrument.currentVersion ||
      (current.document?.contentHash ?? "") !== approvedDocumentHash ||
      current.document?.id !== edition.document?.id ||
      current.document?.contentHash !== edition.document?.contentHash ||
      (current.publication?.digest ?? "") !== approvedDigest ||
      (current.publication?.revision ?? 0) !== approvedRevision ||
      !readyToIssue(current)) throw new Error("Exact approved draft required");
    await tx.$queryRaw`SELECT id FROM "InstrumentVersion" WHERE id = ${current.version.id} FOR UPDATE`;
    const currentArtifacts = await listEditionArtifacts(tx, current.version.id);
    if (artifactApprovalDigest(currentArtifacts) !== approvedArtifacts || currentArtifacts.some(item => item.sealedAt)) {
      throw new Error("Approved supporting files changed");
    }
    const publication = current.publication;
    const profile04 = current.instrument.reference === profile04Reference && number === profile04Edition;
    if (profile04 && (!publication || publication.digest !== expectedProfile04Digest(current) || currentArtifacts.length)) {
      throw new Error("Exact approved Edition 04 composition required");
    }
    const profileDecision = profile04 ? await requirePublicationDecision(tx, "ISSUE_PROFILE_ED04",
      current.version.id, publication!.digest) : null;
    if (profileDecision) {
      if (profileDecision.decisionByUserId === actor) throw new Error("Separate administrative executor required");
      await requirePublicationExecutor(tx, actor);
    }

    const standingSco = current.instrument.reference === "FW-SCO-2026-001" && number === 1
      ? standingScoNativeEdition() : null;
    if (standingSco && (!publication || publication.mode !== "NATIVE" || currentArtifacts.length ||
      current.instrument.title !== standingSco.title || current.origin.displayName !== standingSco.origin ||
      JSON.stringify(readNativePayload(publication).blocks) !== JSON.stringify(standingSco.blocks))) {
      throw new Error("The approved Standing SCO substance is required");
    }

    const now = new Date();
    if (currentArtifacts.length) {
      const sealed = await tx.$executeRaw`
        UPDATE "InstrumentEditionArtifact" SET "sealedAt" = ${now}
        WHERE "versionId" = ${current.version.id} AND "sealedAt" IS NULL
      `;
      if (sealed !== currentArtifacts.length) throw new Error("Approved supporting files changed");
    }
    if (publication) {
      const sealed = await tx.instrumentNativePublication.updateMany({
        where: { versionId: current.version.id, digest: approvedDigest, revision: approvedRevision, sealedAt: null },
        data: { sealedAt: now },
      });
      if (sealed.count !== 1) throw new Error("Approved draft changed");
    }
    const authority = await recordInstrumentAuthorityWithClient({
      client: tx, instrumentReference: current.instrument.reference, authorityKey: (publication ? "NATIVE_EDITION_ISSUANCE" : issuanceKey) + ":" + current.version.id,
      title: publication ? "Native edition issuance" : "Documentary edition issuance", authorityClass: "RESERVED", holderPartyId: current.origin.id,
      action: publication ? "ISSUE_NATIVE_EDITION" : "ISSUE_DOCUMENTARY_EDITION", conditions: { basis, versionId: current.version.id, edition: number,
        ...(publication ? { digest: publication.digest, revision: publication.revision } : {}),
        ...(profileDecision ? { ...profileDecision, compositionDigest: profile04CompositionDigest } : {}),
        ...(standingSco ? { commercialBaselineDigest: standingScoBaselineDigest, commercialContentDigest: standingSco.digest } : {}),
        ...(currentArtifacts.length ? { supportingArtifactDigest: approvedArtifacts, supportingArtifactIds: currentArtifacts.map(item => item.id) } : {}),
        ...(current.document ? { evidenceId: current.document.id, evidenceHash: current.document.contentHash } : {}) }, actorUserId: actor,
      effectiveAt: now,
    });
    if (!authority.created) throw new Error("Edition issuance authority already exists");
    if (current.instrument.status === "DRAFT") await transitionInstrumentStateWithClient({
      client: tx, instrumentReference: current.instrument.reference, expectedFromStatus: "DRAFT", toStatus: "ISSUED",
      actorUserId: actor, authorityId: authority.authority.id, reason: basis, occurredAt: now,
    });
    const versionUpdated = await tx.instrumentVersion.updateMany({
      where: { id: current.version.id, status: "DRAFT", issuedAt: null },
      data: { status: "ISSUED", issuedAt: now },
    });
    if (versionUpdated.count !== 1) throw new Error("Draft edition changed");
    if (!profile04) {
      const designated = await tx.institutionalInstrument.updateMany({
      where: { id, status: "ISSUED", currentVersion: current.instrument.currentVersion },
      data: { currentVersion: number },
    });
      if (designated.count !== 1) throw new Error("Current edition changed");
    }
    await tx.domainEvent.create({ data: {
      streamType: INSTITUTIONAL_INSTRUMENT_STREAM_TYPE, streamId: id, eventType: INSTRUMENT_EVENT_TYPE.INSTRUMENT_VERSION_ISSUED,
      payload: { versionId: current.version.id, edition: number, previousCurrentVersion: current.instrument.currentVersion, actorUserId: actor, ...(profileDecision ? { decisionId: profileDecision.id } : {}), authorityId: authority.authority.id, ...(publication ? { digest: publication.digest, mode: publication.mode } : {}) },
      occurredAt: now,
    } });
  }, serializable);
}

export function editionResource(id: string, number: number) {
  return { scope: "SUPPORTING_DOCUMENT_VIEW", resourceReference: `institutional-instrument:${id}`, resourceVersion: number } as const;
}

type AtelierEdition = NonNullable<Awaited<ReturnType<typeof getEdition>>>;

export function isEditableEdition(edition: AtelierEdition) {
  const { instrument, version } = edition;
  return version.status === "DRAFT" && !version.issuedAt &&
    ((instrument.status === "DRAFT" && version.number === instrument.currentVersion) ||
      (instrument.status === "ISSUED" && version.number > instrument.currentVersion));
}

export function readyToIssue(edition: AtelierEdition) {
  if (!edition.publication) return Boolean(edition.document);
  const payload = readNativePayload(edition.publication);
  return payload.instrumentId === edition.instrument.id &&
    payload.edition === edition.version.number &&
    payload.reference === edition.instrument.reference &&
    payload.title === edition.instrument.title &&
    payload.origin === edition.origin.displayName &&
    nativeDocumentMatches(payload, edition.document);
}

export function isIssued(edition: AtelierEdition) {
  if (edition.instrument.status !== "ISSUED" || edition.version.status !== "ISSUED" || !edition.version.issuedAt) return false;
  if (!edition.publication) return Boolean(edition.document);
  const payload = readNativePayload(edition.publication);
  return edition.publication.sealedAt?.getTime() === edition.version.issuedAt.getTime() &&
    payload.instrumentId === edition.instrument.id && payload.edition === edition.version.number &&
    nativeDocumentMatches(payload, edition.document);
}
