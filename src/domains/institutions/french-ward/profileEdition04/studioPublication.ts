import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { atelierWhere, getEdition, isIssued } from "@/domains/instruments/atelier/commands";
import { publicationDigest, readNativePayload } from "@/domains/instruments/atelier/nativeContent";
import { requirePublicationExecutor } from "../publicationDecision";
import { expectedProfile04Digest, profile04CompositionDigest, profile04Edition, profile04NativePayload, profile04Reference } from "./issuedIdentity";
import type { Prisma } from "@axpt/source-authority-join";

export type Profile04PublicationReadClient = Pick<
  Prisma.TransactionClient,
  "institutionalInstrument" |
  "instrumentEvidence" |
  "instrumentAuthority" |
  "domainEvent"
>;

export async function loadStudioProfile04(
  client: Profile04PublicationReadClient = atelierPrisma,
) {
  const instrument = await client.institutionalInstrument.findUnique({
    where: { reference: profile04Reference }, select: { id: true },
  });
  if (!instrument) return null;
  return getEdition(client, instrument.id, profile04Edition);
}

export async function issuedStudioProfile04(
  client: Profile04PublicationReadClient = atelierPrisma,
) {
  const edition = await loadStudioProfile04(client);
  const publication = edition?.publication;
  if (!edition || !publication || publication.digest !== expectedProfile04Digest(edition) || !isIssued(edition)) return null;
  const [authority, duplicate] = await client.instrumentAuthority.findMany({
    take: 2,
    where: {
      instrumentId: edition.instrument.id, authorityKey: "NATIVE_EDITION_ISSUANCE:" + edition.version.id,
      action: "ISSUE_NATIVE_EDITION", revokedAt: null, effectiveAt: { lte: new Date() },
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
  });
  const conditions = authority?.conditions as Record<string, unknown> | undefined;
  if (duplicate || !conditions || conditions.digest !== publication.digest || conditions.versionId !== edition.version.id ||
      conditions.edition !== profile04Edition || conditions.compositionDigest !== profile04CompositionDigest ||
      typeof conditions.id !== "string") return null;
  const decision = await client.domainEvent.findUnique({ where: { id: conditions.id } });
  const approval = decision?.payload as Record<string, unknown> | undefined;
  if (decision?.streamType !== "FrenchWardPublicationDecision" || decision.eventType !== "ISSUE_PROFILE_ED04" ||
      decision.streamId !== edition.version.id || approval?.digest !== publication.digest ||
      approval.decisionByUserId !== conditions.decisionByUserId || approval.evidenceReference !== conditions.evidenceReference ||
      approval.evidenceDigest !== conditions.evidenceDigest) return null;
  return {
    digest: publication.digest,
    title: edition.instrument.title,
    authorityId: authority.id,
  };
}

export async function prepareStudioProfile04(executorId: string) {
  return atelierPrisma.$transaction(async tx => {
    await requirePublicationExecutor(tx, executorId);
    const parties = { where: { role: "PRINCIPAL", authorityClass: "DOCUMENTARY_INSTRUMENT_ORIGIN" } } as const;
    let instrument = await tx.institutionalInstrument.findUnique({
      where: { reference: profile04Reference }, include: { parties },
    });
    if (!instrument) {
      // The source-backed Edition 03 can exist with no Studio instrument row.
      // Start this Studio lineage at Edition 04 without creating an Edition 03 record.
      instrument = await tx.institutionalInstrument.create({
        data: {
          reference: profile04Reference, title: "French-Ward Institutional Profile", kind: "GENERAL",
          currentVersion: profile04Edition, createdByUserId: executorId,
          parties: { create: { displayName: "French-Ward, Inc.", role: "PRINCIPAL", authorityClass: "DOCUMENTARY_INSTRUMENT_ORIGIN" } },
        },
        include: { parties },
      });
      await tx.domainEvent.create({ data: {
        streamType: "InstitutionalInstrument", streamId: instrument.id, eventType: "INSTRUMENT_CREATED",
        payload: { reference: profile04Reference, actorUserId: executorId, initialEdition: profile04Edition },
      } });
    }
    if (instrument.kind !== atelierWhere.kind || instrument.parties.length !== 1 ||
        !((instrument.status === "ISSUED" && instrument.currentVersion === 3) ||
          (instrument.status === "DRAFT" && instrument.currentVersion === profile04Edition))) {
      throw new Error("Existing Studio Profile lineage requires reconciliation");
    }
    const existing = await loadStudioProfile04(tx);
    if (existing?.publication || (existing && (existing.version.status !== "DRAFT" || existing.document))) {
      throw new Error("Existing Edition 04 requires reconciliation");
    }
    const version = existing?.version ?? await tx.instrumentVersion.create({
      data: { instrumentId: instrument.id, number: profile04Edition, createdByUserId: executorId },
    });
    const payload = profile04NativePayload({
      instrumentId: instrument.id, versionId: version.id, title: instrument.title, origin: instrument.parties[0].displayName,
    });
    const digest = publicationDigest(payload);
    await tx.instrumentNativePublication.create({ data: {
      versionId: version.id, mode: "NATIVE", profile: "FORMAL", payload, digest,
    } });
    await tx.domainEvent.create({ data: {
      streamType: "FrenchWardProfileEdition", streamId: version.id, eventType: "PROFILE_EDITION_04_PREPARED",
      payload: { actorUserId: executorId, profile04CompositionDigest, digest, instrumentId: instrument.id },
    } });
  }, { isolationLevel: "Serializable" });
}

export const profile04DraftBeforeFinalCorrections = {
  digest: "2444d1b9a21d2ba3eabd7f6ebba1da9ef68f9ed5a2ae5b179720e0ca33d00f12",
  revision: 2,
} as const;

export async function prepareProfile04FinalCorrections(executorId: string, reviewedDigest: string) {
  return atelierPrisma.$transaction(async tx => {
    await requirePublicationExecutor(tx, executorId);
    const edition = await loadStudioProfile04(tx);
    const prior = edition?.publication;
    if (!edition || edition.document || !prior || edition.version.status !== "DRAFT" ||
        edition.version.issuedAt || prior.sealedAt || reviewedDigest !== profile04DraftBeforeFinalCorrections.digest ||
        prior.digest !== reviewedDigest || prior.revision !== profile04DraftBeforeFinalCorrections.revision) throw new Error("Exact unissued P04 draft required");

    const existingDecision = await tx.domainEvent.findUnique({
      where: { id: "fw-publication-decision:ISSUE_PROFILE_ED04:" + edition.version.id },
      select: { id: true },
    });
    if (existingDecision) throw new Error("Existing issuance decision requires governing reconciliation");

    const previousPayload = readNativePayload(prior);
    const payload = profile04NativePayload({
      instrumentId: edition.instrument.id, versionId: edition.version.id,
      title: edition.instrument.title, origin: edition.origin.displayName,
    });
    const digest = publicationDigest(payload);
    const updated = await tx.instrumentNativePublication.updateMany({
      where: { versionId: edition.version.id, digest: prior.digest, revision: prior.revision, sealedAt: null },
      data: { payload, digest, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new Error("Prepared draft changed. Review it again.");
    await tx.domainEvent.create({ data: {
      streamType: "FrenchWardProfileEdition", streamId: edition.version.id,
      eventType: "PROFILE_EDITION_04_FINAL_CORRECTIONS_PREPARED",
      payload: {
        actorUserId: executorId, previousDigest: prior.digest, previousRevision: prior.revision,
        previousProfile: prior.profile, previousPayload, digest, compositionDigest: profile04CompositionDigest,
        revision: prior.revision + 1,
      },
    } });
    return { digest, compositionDigest: profile04CompositionDigest };
  }, { isolationLevel: "Serializable" });
}
