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
}): Promise<{ reference: string; state: string }> {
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

    // The member row is locked above; all nominations for this member serialize
    // through that lock. An AUTHORIZED nomination is not indefinitely operative
    // merely because its historical state is retained.
    const prior = await tx.frenchWardLoeNomination.findMany({
      where: { memberId: member.id, recipientEmail: input.recipientEmail },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        reference: true, state: true, recipientName: true, recipientPosition: true,
        acceptedSubmission: { select: { id: true } },
        frenchWardLoeInvitationNominationIdBack: { select: {
          status: true, expiresAt: true, revokedAt: true, consumedAt: true,
          frenchWardLoeSubmissionInvitationIdBack: { select: { id: true } },
        } },
      },
    });
    const disposition = resolveLoePriorNominationDisposition(prior, input, now);
    if (disposition.kind === "BLOCK") throw new Error(disposition.reason);
    if (disposition.kind === "REUSE") return { reference: disposition.reference, state: prior.find(row => row.reference === disposition.reference)!.state };
    const data = nominationCreateData(input, {
      id: member.id, bindingId: member.bindingId, instrumentId: member.instrumentId,
      state: member.state, effectiveAt: member.effectiveAt?.getTime() ?? null,
      revokedAt: member.revokedAt?.getTime() ?? null,
    }, { actorUserId: userId, bindingId: scope.id, instrumentId: scope.instrumentId,
      purpose: NOMINATION_PURPOSE, now: now.getTime() }, "LOE-NOM-" + randomUUID());
    const nomination = await tx.frenchWardLoeNomination.create({ data, select: { id: true, reference: true, state: true } });
    await tx.frenchWardLoeEvent.create({ data: {
      nominationId: nomination.id, actorUserId: userId, kind: "NOMINATED",
      eventKey: "LOE_NOMINATED:" + nomination.id, metadata: { memberId: member.id, authorityId: scope.nominationAuthorityId },
      occurredAt: now,
    } });
    return { reference: nomination.reference, state: nomination.state };
  });
}

/** Invitation lifecycle is assessed from authoritative rows, not nomination
 * state alone. Historical invitations remain immutable; a terminal invitation
 * permits a new nomination, never another invitation against the old nomination.
 * The owning transaction must first lock the coordination member row.
 */
export function resolveLoePriorNominationDisposition(
  rows: readonly {
    reference: string; state: string; recipientName: string; recipientPosition: string;
    acceptedSubmission: { id: string } | null;
    frenchWardLoeInvitationNominationIdBack: readonly {
      status: string; expiresAt: Date; revokedAt: Date | null; consumedAt: Date | null;
      frenchWardLoeSubmissionInvitationIdBack: { id: string } | null;
    }[];
  }[],
  input: { recipientName: string; recipientPosition: string },
  now: Date,
): { kind: "NEW" } | { kind: "REUSE"; reference: string } | { kind: "BLOCK"; reason: string } {
  if (!Number.isFinite(now.getTime())) return { kind: "BLOCK", reason: "LOE_NOMINATION_TIME_INVALID" };
  for (const row of rows) {
    // A completed or consumed invitation cannot be restarted by re-nominating.
    if (row.acceptedSubmission ||
        row.frenchWardLoeInvitationNominationIdBack.some(i =>
          i.consumedAt !== null || i.status === "CONSUMED" ||
          i.frenchWardLoeSubmissionInvitationIdBack !== null)) {
      return { kind: "BLOCK", reason: "LOE_NOMINATION_ALREADY_COMPLETED" };
    }
  }
  for (const row of rows) {
    const invitations = row.frenchWardLoeInvitationNominationIdBack;
    const pending = row.state === "NOMINATED" || row.state === "UNDER_REVIEW";
    // Status and timestamps are both considered: expiration is conclusive only
    // once the applicable deadline has passed, or revocation is recorded.
    const operative = invitations.some(i =>
      i.status === "PREPARED" ||
      (i.status === "ISSUED" && i.revokedAt === null &&
       i.expiresAt instanceof Date && i.expiresAt.getTime() > now.getTime()));
    const unresolved = row.state === "AUTHORIZED" && invitations.length === 0;
    if (pending || operative || unresolved) {
      if (row.recipientName !== input.recipientName ||
          row.recipientPosition !== input.recipientPosition)
        return { kind: "BLOCK", reason: "LOE_NOMINATION_ALREADY_PENDING" };
      return { kind: "REUSE", reference: row.reference };
    }
    // Fail closed on any invitation not demonstrably terminal. A revoked
    // invitation or an issued-and-expired invitation is terminal only if
    // no acceptance/submission is present (checked above).
    if (row.state === "AUTHORIZED" && invitations.some(i =>
      !(i.status === "REVOKED" || (i.status === "EXPIRED" && i.expiresAt instanceof Date && i.expiresAt.getTime() <= now.getTime()) || i.revokedAt !== null ||
        (i.status === "ISSUED" && i.expiresAt instanceof Date &&
          i.expiresAt.getTime() <= now.getTime()))))
      return { kind: "BLOCK", reason: "LOE_INVITATION_NOT_TERMINAL" };
  }
  return { kind: "NEW" };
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
