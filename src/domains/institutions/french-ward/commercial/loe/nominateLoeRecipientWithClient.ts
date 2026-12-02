import { randomUUID } from "node:crypto";
import { resolveKomaasChamberAdmissionWithClient } from "../../../../instruments/access/resolveKomaasChamberAdmissionWithClient";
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

import { resolveLoeActorAuthorityWithClient, exactNominationLineageQueries, KOMAAS_LOE_NOMINATION_V1, nominationInstrumentAuthorityQuery } from "./resolveLoeActorAuthorityWithClient";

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
  const reference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE ?? "";
  if (!reference || reference.trim() !== reference || !userId || !sessionId) {
    throw new Error("LOE_NOMINATION_CONTEXT_UNQUALIFIED");
  }

  const now = new Date();
  const active = { state: "ACTIVE" as const, effectiveAt: { lte: now }, revokedAt: null };
  const policy = KOMAAS_LOE_NOMINATION_V1;
  const member = await client.institutionalCoordinationMember.findFirst({
    where: {
      id: input.memberId,
      ...active,
      binding: { is: {
        ...active,
        reference,
        representativeUserId: userId,
        instrument: { is: {
          reference: policy.instrumentReference,
          kind: "COOPERATION_FRAMEWORK",
          status: { in: ["EXECUTED", "ACTIVE"] },
        } },
      } },
    },
    select: {
      id: true, instrumentId: true, bindingId: true, institutionPartyId: true, evidenceId: true,
      binding: { select: {
        institutionPartyId: true, representativePartyId: true, instrumentVersionId: true,
        roomId: true, authorityId: true, evidenceId: true,
      } },
    },
  });
  if (!member) throw new Error("LOE_NOMINATION_LINEAGE_UNQUALIFIED");

  const nominations = await client.instrumentDelegationAcceptance.findMany({
    where: {
      instrumentId: member.instrumentId,
      holderPartyId: member.binding.representativePartyId,
      recipientUserId: userId,
      contractVersion: policy.contractVersion,
      action: policy.action,
      resourceReference: policy.resourceReference,
      capability: policy.capability,
      issuedAt: { lte: now },
      acceptedAt: { lte: now },
      effectiveAt: { lte: now },
      withdrawnAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      delegatedAuthority: { is: {
        ...nominationInstrumentAuthorityQuery({ userId, instrumentId: member.instrumentId, now }),
        authorityKey: policy.authorityKey,
        authorityClass: policy.authorityClass,
      } },
    },
    take: 2,
    select: {
      id: true, delegatedAuthorityId: true, issuerAuthorityId: true, issuerPartyId: true,
      issuerUserId: true, acceptorAuthorityId: true, acceptorPartyId: true, acceptedByUserId: true,
      evidenceId: true, evidenceContentHash: true,
    },
  });
  if (nominations.length !== 1) throw new Error("LOE_NOMINATION_LINEAGE_UNQUALIFIED");

  const acceptance = nominations[0];
  const binding = member.binding;
  const lineage: NominationLineage = {
    userId, now, memberId: member.id, bindingId: member.bindingId, instrumentId: member.instrumentId,
    memberPartyId: member.institutionPartyId, memberEvidenceId: member.evidenceId,
    institutionPartyId: binding.institutionPartyId, representativePartyId: binding.representativePartyId,
    instrumentVersionId: binding.instrumentVersionId, roomId: binding.roomId,
    bindingAuthorityId: binding.authorityId, bindingEvidenceId: binding.evidenceId,
    nominationAuthorityId: acceptance.delegatedAuthorityId, acceptanceId: acceptance.id,
    issuerAuthorityId: acceptance.issuerAuthorityId, issuerPartyId: acceptance.issuerPartyId,
    issuerUserId: acceptance.issuerUserId, acceptorAuthorityId: acceptance.acceptorAuthorityId,
    acceptorPartyId: acceptance.acceptorPartyId, acceptedByUserId: acceptance.acceptedByUserId,
    evidenceId: acceptance.evidenceId, evidenceContentHash: acceptance.evidenceContentHash,
    authorityKey: policy.authorityKey, resourceReference: policy.resourceReference, capability: policy.capability,
  };
  return ownLoeNomination(client, input, lineage, sessionId, reference);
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
/** Private candidate binding. No caller is authorized. Positive protected admission
 * and purpose-specific authority remain unavailable; never substitute a candidate match. */
async function ownLoeNomination(client:PrismaClient, raw:unknown, lineage:NominationLineage, sessionId:string, bindingReference:string) {
  assertLoeRuntimeEnabled();
  return await runLoeOwnedTransaction(client, async tx=>{
    await acquireLoeRowLocksInTransaction(tx,planNominationOwnerLocks(lineage,sessionId));
    const now=new Date();
    const queries=exactNominationLineageQueries({...lineage,now});
    const members=await tx.institutionalCoordinationMember.findMany({where:{AND:[queries.member,{binding:{is:{reference:bindingReference}}}]},take:2});
    const authorities=await tx.instrumentAuthority.findMany({where:queries.authority,take:2});
    if(members.length!==1||authorities.length!==1) throw new Error("LOE_NOMINATION_LINEAGE_UNQUALIFIED");
    const session = await tx.session.findFirst({
      where: {
        id: sessionId, userId: lineage.userId, status: "active",
        startedAt: { lte: now }, endedAt: null, invalidatedAt: null, expiresAt: { gt: now },
      },
      select: { id: true },
    });
    if (!session) throw new Error("LOE_NOMINATION_SESSION_UNQUALIFIED");
    const admission = await resolveKomaasChamberAdmissionWithClient({ client: tx, userId: lineage.userId, now });
    if (!admission.allowed) throw new Error("LOE_NOMINATION_ADMISSION_UNQUALIFIED");
    await resolveLoeActorAuthorityWithClient({client:tx,action:"NOMINATE_LOE_RECIPIENT",lineage,sessionId,now});
    const m=members[0];
    const data=nominationCreateData(raw,{id:m.id,bindingId:m.bindingId,instrumentId:m.instrumentId,state:m.state,effectiveAt:m.effectiveAt?.getTime()??null,revokedAt:m.revokedAt?.getTime()??null},{actorUserId:lineage.userId,bindingId:lineage.bindingId,instrumentId:lineage.instrumentId,purpose:NOMINATION_PURPOSE,now:now.getTime()},`LOE-NOM-${randomUUID()}`);
    const nomination=await tx.frenchWardLoeNomination.create({data,select:{id:true,reference:true}});
    await tx.frenchWardLoeEvent.create({data:{nominationId:nomination.id,actorUserId:lineage.userId,kind:"NOMINATED",eventKey:"LOE_NOMINATED:"+nomination.id,metadata:{memberId:m.id},occurredAt:now}});
    return {reference:nomination.reference};
  });
}
