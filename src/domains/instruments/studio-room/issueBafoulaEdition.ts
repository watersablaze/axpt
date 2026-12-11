import type { Prisma, PrismaClient } from "@axpt/source-authority-join";
import type { Principal } from "@/domains/auth/types";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { loadSourceAuthorityPresentationWithClient } from "../source-authority/presentation/loadSourceAuthorityPresentationWithClient";
import { recordInstrumentAuthorityWithClient } from "../commands/recordInstrumentAuthorityWithClient";
import { transitionInstrumentStateWithClient } from "../commands/transitionInstrumentStateWithClient";
import { INSTITUTIONAL_INSTRUMENT_STREAM_TYPE } from "../stream";
import { INSTRUMENT_EVENT_TYPE } from "../eventTypes";
import { bafoulaResource, roomProjectionDigest } from "./releasedPublication";

type Reader = Pick<Prisma.TransactionClient,
  "institutionalInstrument" | "instrumentVersion" | "sourceAuthorityRecord" | "sourceAuthorityProfileParticulars">;

export async function reviewBafoulaDraft(client: Reader) {
  const instrument = await client.institutionalInstrument.findUnique({
    where: { reference: bafoulaResource.resourceReference },
    select: { id: true, kind: true, status: true, currentVersion: true,
      versions: { where: { number: 1 }, select: { id: true, status: true, issuedAt: true } } },
  });
  const version = instrument?.versions[0];
  if (!instrument || instrument.kind !== "SOURCE_AUTHORITY" || instrument.status !== "DRAFT" ||
      instrument.currentVersion !== 1 || version?.status !== "DRAFT" || version.issuedAt) return null;
  const publication = await loadSourceAuthorityPresentationWithClient({
    client, instrumentReference: bafoulaResource.resourceReference, audience: "RECIPIENT",
  });
  if (publication.identity.instrumentId !== instrument.id || publication.identity.versionId !== version.id ||
      publication.identity.versionNumber !== 1) return null;
  return { instrumentId: instrument.id, versionId: version.id, publication, digest: roomProjectionDigest(publication) };
}

export async function issueBafoulaEdition01(client: PrismaClient, actor: Principal, approval: {
  instrumentId: string; versionId: string; digest: string; issuer: string; basis: string;
}) {
  if (!isAdmin(actor) || !actor.permissions.includes(PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE)) {
    throw new Error("Bafoula issuance requires an authorized administrator");
  }
  const issuer = approval.issuer.trim();
  const basis = approval.basis.trim();
  if (!issuer || issuer.length > 191 || !basis || basis.length > 500 || !/^[a-f0-9]{64}$/.test(approval.digest)) {
    throw new Error("Issuing authority, approval reference and reviewed digest are required");
  }

  return client.$transaction(async tx => {
    const operator = await tx.user.findFirst({
      where: { id: actor.userId, userRoles: { some: { isActive: true, revokedAt: null,
        role: { rolePermissions: { some: { permission: { key: PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE } } } } } } },
      select: { id: true },
    });
    if (!operator) throw new Error("Bafoula issuance requires persisted institutional permission");
    await tx.$queryRaw`SELECT id FROM "InstitutionalInstrument" WHERE reference = ${bafoulaResource.resourceReference} FOR UPDATE`;
    const draft = await reviewBafoulaDraft(tx);
    if (!draft || draft.instrumentId !== approval.instrumentId || draft.versionId !== approval.versionId ||
        draft.digest !== approval.digest) throw new Error("Exact reviewed Bafoula Edition 01 draft required");

    const now = new Date();
    const authority = await recordInstrumentAuthorityWithClient({
      client: tx, instrumentReference: bafoulaResource.resourceReference,
      authorityKey: "SOURCE_AUTHORITY_EDITION_ISSUANCE:" + draft.versionId,
      title: "Bafoula Source Authority Edition 01 issuance", authorityClass: "RESERVED",
      action: "ISSUE_SOURCE_AUTHORITY_EDITION",
      conditions: { issuer, basis, versionId: draft.versionId, edition: 1, recipientProjectionDigest: draft.digest },
      effectiveAt: now, actorUserId: operator.id,
    });
    if (!authority.created) throw new Error("Edition issuance authority already recorded");
    await transitionInstrumentStateWithClient({
      client: tx, instrumentReference: bafoulaResource.resourceReference, expectedFromStatus: "DRAFT",
      toStatus: "ISSUED", actorUserId: operator.id, authorityId: authority.authority.id, reason: basis, occurredAt: now,
    });
    const version = await tx.instrumentVersion.updateMany({
      where: { id: draft.versionId, instrumentId: draft.instrumentId, number: 1, status: "DRAFT", issuedAt: null },
      data: { status: "ISSUED", issuedAt: now },
    });
    if (version.count !== 1) throw new Error("Bafoula Edition 01 changed during issuance");
    await tx.domainEvent.create({ data: {
      streamType: INSTITUTIONAL_INSTRUMENT_STREAM_TYPE, streamId: draft.instrumentId,
      eventType: INSTRUMENT_EVENT_TYPE.INSTRUMENT_VERSION_ISSUED, occurredAt: now,
      payload: { versionId: draft.versionId, edition: 1, authorityId: authority.authority.id,
        actorUserId: operator.id, recipientProjectionDigest: draft.digest },
    } });
    return { instrumentId: draft.instrumentId, versionId: draft.versionId };
  }, { isolationLevel: "Serializable" });
}
