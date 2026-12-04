import type { PrismaClient } from "@prisma/client";
import { KOMAAS_FOUNDATIONAL, resolveKomaasFoundationalParticipation } from "../../../../instruments/access/komaasFoundationalParticipation";
import { nominationInstrumentAuthorityQuery, KOMAAS_LOE_NOMINATION_V1 } from "./resolveLoeActorAuthorityWithClient";

type Client = Pick<PrismaClient, "domainEvent" | "instrumentAuthority" | "institutionalCoordinationBinding">;

/** Foundational acknowledgement admits the workspace. An exact partnership
 * authority record separately admits nomination for the canonical representative. */
export async function loadKomaasLoeAcceptanceTarget(client: Client, userId: string, now: Date) {
  const komana = KOMAAS_FOUNDATIONAL.recipients.komana;
  const reference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE;
  const nominationAuthorityId = process.env.KOMAAS_LOE_NOMINATION_AUTHORITY_ID;
  if (userId !== komana.id || !reference || reference.trim() !== reference ||
      !nominationAuthorityId || nominationAuthorityId.trim() !== nominationAuthorityId) return null;

  const participation = await resolveKomaasFoundationalParticipation({ client, userId, email: komana.email, now });
  if (participation.stage === "DENIED" || !participation.invitationId || !participation.agreementSha256) return null;

  const binding = await client.institutionalCoordinationBinding.findFirst({
    where: {
      reference, representativeUserId: userId, state: "ACTIVE", effectiveAt: { lte: now }, revokedAt: null,
      instrument: { is: { reference: KOMAAS_LOE_NOMINATION_V1.instrumentReference,
        kind: "COOPERATION_FRAMEWORK", status: { in: ["EXECUTED", "ACTIVE"] } } },
      authority: { is: { authorityClass: { not: "PROHIBITED" }, effectiveAt: { lte: now },
        revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } },
    },
    select: { id: true, instrumentId: true, representativePartyId: true, authorityId: true,
      representativeParty: { select: { instrumentId: true, userId: true } },
      authority: { select: { instrumentId: true, holderPartyId: true } } },
  });
  if (!binding || binding.representativeParty.instrumentId !== binding.instrumentId ||
      binding.representativeParty.userId !== userId || binding.authority.instrumentId !== binding.instrumentId ||
      binding.authority.holderPartyId !== binding.representativePartyId ||
      binding.authorityId === nominationAuthorityId) return null;

  const authority = await client.instrumentAuthority.findFirst({
    where: {
      ...nominationInstrumentAuthorityQuery({ userId, instrumentId: binding.instrumentId, now }),
      id: nominationAuthorityId, holderPartyId: binding.representativePartyId,
      authorityKey: KOMAAS_LOE_NOMINATION_V1.authorityKey, authorityClass: { in: ["RESERVED", "DELEGATED"] },
    },
    select: { id: true, conditions: true },
  });
  const conditions = authority?.conditions;
  if (!conditions || typeof conditions !== "object" || Array.isArray(conditions) ||
      conditions.resourceReference !== KOMAAS_LOE_NOMINATION_V1.resourceReference ||
      conditions.capability !== KOMAAS_LOE_NOMINATION_V1.capability ||
      conditions.bindingId !== binding.id) return null;
  return {
    id: binding.id, instrumentId: binding.instrumentId, bindingAuthorityId: binding.authorityId, nominationAuthorityId,
    userId, invitationId: participation.invitationId, agreementSha256: participation.agreementSha256,
    admitted: participation.stage === "ACKNOWLEDGED",
    requiresIndividualAcceptance: conditions.requiresIndividualAcceptance === true,
  };
}

export const LOE_ACCEPTANCE_VERSION = "KOMAAS_LOE_NOMINATION_CONSENT_V1";
export const LOE_ACCEPTANCE_EVENT = "KOMAAS_LOE_NOMINATION_ACCEPTED";
type Target = NonNullable<Awaited<ReturnType<typeof loadKomaasLoeAcceptanceTarget>>>;

export function loeAcceptancePayload(target: Target) {
  return {
    userId: target.userId, invitationId: target.invitationId,
    agreementSha256: target.agreementSha256, bindingId: target.id,
    nominationAuthorityId: target.nominationAuthorityId, consent: LOE_ACCEPTANCE_VERSION,
  };
}

export async function hasKomaasLoeScopedAcceptance(client: Client, target: Target, now: Date) {
  const event = await client.domainEvent.findFirst({
    where: {
      streamType: KOMAAS_FOUNDATIONAL.streamType, streamId: target.invitationId,
      eventType: LOE_ACCEPTANCE_EVENT, eventVersion: 1, occurredAt: { lte: now },
      AND: Object.entries(loeAcceptancePayload(target)).map(([key, value]) => ({
        payload: { path: [key], equals: value },
      })),
    },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: { metadata: true },
  });
  const metadata = event?.metadata;
  return !!metadata && typeof metadata === "object" && !Array.isArray(metadata) &&
    metadata.actorUserId === target.userId && typeof metadata.sessionId === "string" &&
    metadata.sessionId.trim().length > 0 && metadata.source === "komaas.foundational-orientation";
}

export async function resolveKomaasLoeNominationScope(client: Client, userId: string, now: Date) {
  const target = await loadKomaasLoeAcceptanceTarget(client, userId, now);
  if (!target?.admitted || (target.requiresIndividualAcceptance &&
      !await hasKomaasLoeScopedAcceptance(client, target, now))) return null;
  return { id: target.id, instrumentId: target.instrumentId,
    bindingAuthorityId: target.bindingAuthorityId, nominationAuthorityId: target.nominationAuthorityId };
}
