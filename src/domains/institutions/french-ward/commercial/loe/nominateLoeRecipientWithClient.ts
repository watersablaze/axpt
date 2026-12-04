import { randomUUID } from "node:crypto";
import { resolveKomaasLoeNominationScope } from "./resolveKomaasLoeNominationScope";
import { assertLoeRuntimeEnabled, acquireLoeRowLocksInTransaction, runLoeOwnedTransaction, planLoeRowLocks, type LoeLockTarget } from "./loeRuntimeBoundary";
import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import { parseNomination, prepareNomination, type OriginationContext, type QualifiedMember } from "./loeApplicationContract";

/** Preparation only: scope is supplied by the future canonical authority resolver.
 * No delegate calls or authority decisions occur in this module. */
export function nominationMemberQuery(raw: unknown, ctx: OriginationContext): Prisma.InstitutionalCoordinationMemberWhereInput {
  const input = parseNomination(raw);
  if (!ctx.actorUserId || !ctx.bindingId || !ctx.instrumentId || !ctx.purpose || !Number.isFinite(ctx.now)) throw new Error("INVALID_CONTEXT");
  const now = new Date(ctx.now);
  if (!Number.isFinite(now.getTime())) throw new Error("INVALID_CONTEXT");
  return {
    id: input.memberId, bindingId: ctx.bindingId, instrumentId: ctx.instrumentId,
    state: "ACTIVE", effectiveAt: { lte: now }, revokedAt: null,
    binding: { is: { id: ctx.bindingId, instrumentId: ctx.instrumentId,
      representativeUserId: ctx.actorUserId, state: "ACTIVE", effectiveAt: { lte: now }, revokedAt: null } }
  };
}

/** Server-reserved reference, not a client-supplied nomination field.
 * This returns data only; transaction locks, authority and event writing remain unbound. */
export function nominationCreateData(raw: unknown, member: QualifiedMember, ctx: OriginationContext, reference: string): Prisma.FrenchWardLoeNominationUncheckedCreateInput {
  nominationMemberQuery(raw, ctx);
  if (typeof reference !== "string" || !reference.trim() || reference !== reference.trim() || reference.length > 200 || /[\u0000-\u001f\u007f]/.test(reference)) throw new Error("INVALID_REFERENCE");
  return { ...prepareNomination(raw, member, ctx), reference, createdAt: new Date(ctx.now) };
}

import { exactNominationLineageQueries, nominationAuthorityCandidateQuery } from "./resolveLoeActorAuthorityWithClient";

type NominationLineage = Parameters<typeof exactNominationLineageQueries>[0];

const NOMINATION_PURPOSE =
  "Expression of interest in the ethical commercialization of natural resources through the Komaas–French-Ward partnership.";

/** The protected route supplies server-authenticated user and persisted session IDs. */
export async function nominateLoeRecipientWithClient(params: {
  client: PrismaClient;
  raw: unknown;
  userId: string;
  sessionId: string;
}): Promise<{ reference: string }> {
  assertLoeRuntimeEnabled();
  const { client, raw, userId, sessionId } = params;
  const input = parseNomination(raw);
  return runLoeOwnedTransaction(client, async tx => {
    // Use the canonical generated transaction client, not the narrower
    // external PrismaClient type. Resolve within the serializable boundary.
    const scope = await resolveKomaasLoeNominationScope(tx, userId, new Date());
    if (!scope) throw new Error("LOE_NOMINATION_LINEAGE_UNQUALIFIED");
    await acquireLoeRowLocksInTransaction(tx, [
      { table: "User", id: userId },
      { table: "Session", id: sessionId },
      { table: "InstitutionalInstrument", id: scope.instrumentId },
      { table: "InstrumentAuthority", id: scope.bindingAuthorityId },
      { table: "InstrumentAuthority", id: scope.nominationAuthorityId },
      { table: "InstitutionalCoordinationBinding", id: scope.id },
      { table: "InstitutionalCoordinationMember", id: input.memberId },
    ]);
    const now = new Date();
    const session = await tx.session.findFirst({
      where: { id: sessionId, userId, status: "active", startedAt: { lte: now },
        endedAt: null, invalidatedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (!session) throw new Error("LOE_NOMINATION_SESSION_UNQUALIFIED");
    const current = await resolveKomaasLoeNominationScope(tx, userId, now);
    if (!current || current.id !== scope.id || current.instrumentId !== scope.instrumentId ||
        current.bindingAuthorityId !== scope.bindingAuthorityId ||
        current.nominationAuthorityId !== scope.nominationAuthorityId) {
      throw new Error("LOE_NOMINATION_LINEAGE_UNQUALIFIED");
    }
    const member = await tx.institutionalCoordinationMember.findFirst({
      where: { ...nominationAuthorityCandidateQuery({
        userId, memberId: input.memberId, bindingId: scope.id, instrumentId: scope.instrumentId, now,
      }), evidence: { is: { instrumentId: scope.instrumentId } } },
    });
    if (!member) throw new Error("LOE_NOMINATION_MEMBER_UNQUALIFIED");

    const existing = await tx.frenchWardLoeNomination.findFirst({
      where: { memberId: member.id, recipientEmail: input.recipientEmail,
        state: { in: ["NOMINATED", "UNDER_REVIEW", "AUTHORIZED"] } },
      select: { reference: true, recipientName: true, recipientPosition: true },
    });
    if (existing) {
      if (existing.recipientName !== input.recipientName || existing.recipientPosition !== input.recipientPosition) {
        throw new Error("LOE_NOMINATION_ALREADY_PENDING");
      }
      return { reference: existing.reference };
    }
    const data = nominationCreateData(input, {
      id: member.id, bindingId: member.bindingId, instrumentId: member.instrumentId,
      state: member.state, effectiveAt: member.effectiveAt?.getTime() ?? null,
      revokedAt: member.revokedAt?.getTime() ?? null,
    }, { actorUserId: userId, bindingId: scope.id, instrumentId: scope.instrumentId,
      purpose: NOMINATION_PURPOSE, now: now.getTime() }, "LOE-NOM-" + randomUUID());
    const nomination = await tx.frenchWardLoeNomination.create({ data, select: { id: true, reference: true } });
    await tx.frenchWardLoeEvent.create({ data: {
      nominationId: nomination.id, actorUserId: userId, kind: "NOMINATED",
      eventKey: "LOE_NOMINATED:" + nomination.id, metadata: { memberId: member.id, authorityId: scope.nominationAuthorityId },
      occurredAt: now,
    } });
    return { reference: nomination.reference };
  });
}

/** Candidate rows only. This is not a complete lock or competence proof. */
export function planNominationOwnerLocks(p: NominationLineage, sessionId: string): LoeLockTarget[] {
  exactNominationLineageQueries(p);
  return planLoeRowLocks([
    {table:"User",id:p.userId},{table:"Session",id:sessionId},
    {table:"User",id:p.issuerUserId},{table:"User",id:p.acceptedByUserId},
    {table:"InstitutionalInstrument",id:p.instrumentId},{table:"InstrumentVersion",id:p.instrumentVersionId},
    ...[p.memberPartyId,p.institutionPartyId,p.representativePartyId,p.issuerPartyId,p.acceptorPartyId].map(id=>({table:"InstrumentParty" as const,id})),
    ...[p.bindingAuthorityId,p.nominationAuthorityId,p.issuerAuthorityId,p.acceptorAuthorityId].map(id=>({table:"InstrumentAuthority" as const,id})),
    ...[p.memberEvidenceId,p.bindingEvidenceId,p.evidenceId].map(id=>({table:"InstrumentEvidence" as const,id})),
    {table:"InstrumentDelegationAcceptance",id:p.acceptanceId},{table:"InstitutionalCoordinationBinding",id:p.bindingId},{table:"InstitutionalCoordinationMember",id:p.memberId},
  ]);
}
