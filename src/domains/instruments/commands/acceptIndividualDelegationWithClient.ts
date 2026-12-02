import { getPrincipal } from "@/domains/auth/getPrincipal";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { getSessionFromCookie } from "@/lib/auth/session";
import { readFoundationalDelegationDecision } from "../access/foundationalDelegationDecision";
import { findIndividualDelegationContract } from "../access/individualDelegationAcceptanceContract";
import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import { inspectIndividualDelegationAcceptance } from "../access/resolveIndividualDelegationAcceptanceWithClient";

import { INSTRUMENT_EVENT_TYPE } from "../eventTypes";
import { INSTITUTIONAL_INSTRUMENT_STREAM_TYPE } from "../stream";

type Snapshot = Parameters<typeof inspectIndividualDelegationAcceptance>[0];
const fields = ["instrumentId","delegatedAuthorityId","holderPartyId","recipientUserId","issuerAuthorityId","issuerPartyId","issuerUserId","evidenceId","evidenceContentHash","acceptorAuthorityId","acceptorPartyId","acceptedByUserId","contractVersion","action","resourceReference","capability","issuedAt","acceptedAt","effectiveAt","expiresAt"] as const;
type AcceptanceData = Pick<Snapshot, typeof fields[number]>;
const same = (a: unknown,b: unknown) => a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
/** Pure structural mapper; not proof of authenticated or competent issuance. */
export function planIndividualDelegationAcceptance(candidate: Snapshot, existing: Snapshot | null, now: Date): { kind: "REPLAY"; id: string } | { kind: "CREATE"; data: AcceptanceData } {
  const contract = findIndividualDelegationContract(candidate.delegatedAuthority.authorityKey);
  if (!contract) throw new Error("PHYSICAL_CONTRACT_UNQUALIFIED");
  const check = inspectIndividualDelegationAcceptance(candidate,{delegatedAuthorityId:candidate.delegatedAuthorityId,recipientUserId:candidate.recipientUserId,authorityKey:contract.authorityKey,now});
  if (!check.qualified) throw new Error(check.reason);
  if (existing) {
    const current = inspectIndividualDelegationAcceptance(existing,{delegatedAuthorityId:candidate.delegatedAuthorityId,recipientUserId:candidate.recipientUserId,authorityKey:contract.authorityKey,now});
    if (!current.qualified || !fields.every(k=>same(candidate[k],existing[k]))) throw new Error("ACCEPTANCE_RETRY_CONFLICT");
    return {kind:"REPLAY" as const,id:existing.id};
  }
  const data: AcceptanceData = {
    instrumentId:candidate.instrumentId,delegatedAuthorityId:candidate.delegatedAuthorityId,holderPartyId:candidate.holderPartyId,recipientUserId:candidate.recipientUserId,
    issuerAuthorityId:candidate.issuerAuthorityId,issuerPartyId:candidate.issuerPartyId,issuerUserId:candidate.issuerUserId,evidenceId:candidate.evidenceId,evidenceContentHash:candidate.evidenceContentHash,
    acceptorAuthorityId:candidate.acceptorAuthorityId,acceptorPartyId:candidate.acceptorPartyId,acceptedByUserId:candidate.acceptedByUserId,contractVersion:candidate.contractVersion,action:candidate.action,resourceReference:candidate.resourceReference,capability:candidate.capability,issuedAt:candidate.issuedAt,acceptedAt:candidate.acceptedAt,effectiveAt:candidate.effectiveAt,expiresAt:candidate.expiresAt,
  };
  return {kind:"CREATE" as const,data};
}
/** Pure event projection; never evidence of a committed operation. */
export function mapDelegationAcceptedEvent(
  id: string, data: AcceptanceData, registration?: { actorUserId: string; recordedAt: Date },
) {
  return {
    streamType: INSTITUTIONAL_INSTRUMENT_STREAM_TYPE,
    streamId: data.instrumentId,
    eventType: INSTRUMENT_EVENT_TYPE.INSTRUMENT_DELEGATION_ACCEPTED,
    payload: { acceptanceId: id, delegatedAuthorityId: data.delegatedAuthorityId,
      holderPartyId: data.holderPartyId, recipientUserId: data.recipientUserId,
      issuerAuthorityId: data.issuerAuthorityId, issuerPartyId: data.issuerPartyId, issuerUserId: data.issuerUserId,
      acceptorAuthorityId: data.acceptorAuthorityId, acceptorPartyId: data.acceptorPartyId,
      evidenceId: data.evidenceId, evidenceContentHash: data.evidenceContentHash,
      contractVersion: data.contractVersion, action: data.action, resourceReference: data.resourceReference,
      capability: data.capability, issuedAt: data.issuedAt.toISOString(), acceptedAt: data.acceptedAt.toISOString(),
      effectiveAt: data.effectiveAt.toISOString(), expiresAt: data.expiresAt?.toISOString() ?? null },
    metadata: registration ? {
      actorUserId: registration.actorUserId,
      institutionalAcceptedByUserId: data.acceptedByUserId,
      source: "instrument.command.register-documentary-delegation",
    } : {
      actorUserId: data.acceptedByUserId,
      institutionalAcceptedByUserId: data.acceptedByUserId,
      source: "instrument.command.accept-individual-delegation",
    },
    occurredAt: registration?.recordedAt ?? data.acceptedAt,
  };
}
/** Registers one or more already-issued grants in one Serializable transaction. */
export async function acceptIndividualDelegationWithClient(input: {
  client: Pick<PrismaClient, "$transaction">;
} & ({ delegatedAuthorityId: string } | { delegatedAuthorityIds: readonly string[] })) {
  if (process.env.KOMAAS_FOUNDATIONAL_REGISTRATION_ENABLED !== "true") {
    throw new Error("INDEPENDENT_GOVERNING_ROOT_UNQUALIFIED");
  }
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal || principal.sessionId !== session.persistedSessionId ||
      principal.userId !== session.userId || !principal.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH)) {
    throw new Error("DELEGATION_REGISTRAR_UNAUTHORIZED");
  }
  const ids = [...("delegatedAuthorityIds" in input ? input.delegatedAuthorityIds : [input.delegatedAuthorityId])].sort();
  if (![1, 3].includes(ids.length) || new Set(ids).size !== ids.length ||
      ids.some(id => !id || id.trim() !== id)) throw new Error("INVALID_DELEGATION_REGISTRATION");

  const registrar = principal.userId;
  const sessionId = session.persistedSessionId;
  return input.client.$transaction(async (tx: Prisma.TransactionClient) => {
    const now = new Date();
    const activeSession = await tx.session.findFirst({
      where: { id: sessionId, userId: registrar, status: "active", endedAt: null,
        invalidatedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (!activeSession) throw new Error("DELEGATION_REGISTRAR_UNAUTHORIZED");

    const results: { id: string; created: boolean }[] = [];
    for (const id of ids) {
      const delegatedAuthority = await tx.instrumentAuthority.findUnique({
        where: { id }, include: { holderParty: true, instrument: true },
      });
      if (!delegatedAuthority?.holderParty || !delegatedAuthority.conditions ||
          typeof delegatedAuthority.conditions !== "object" || Array.isArray(delegatedAuthority.conditions)) {
        throw new Error("DELEGATION_AUTHORITY_UNQUALIFIED");
      }
      const evidenceId = (delegatedAuthority.conditions as Record<string, unknown>).individualEligibilityEvidenceId;
      if (typeof evidenceId !== "string") throw new Error("DELEGATION_EVIDENCE_UNQUALIFIED");
      const evidence = await tx.instrumentEvidence.findUnique({ where: { id: evidenceId } });
      const approved = evidence && readFoundationalDelegationDecision(evidence, id);
      if (!evidence || !evidence.contentHash || !approved || approved.registrarUserId !== registrar) {
        throw new Error("INDEPENDENT_GOVERNING_ROOT_UNQUALIFIED");
      }

      const { grant } = approved;
      if (grant.instrumentId !== delegatedAuthority.instrumentId ||
          grant.authorityKey !== delegatedAuthority.authorityKey ||
          grant.holderPartyId !== delegatedAuthority.holderParty.id || grant.evidenceId !== evidence.id) {
        throw new Error("DELEGATION_DOCUMENT_MISMATCH");
      }
      const issuerAuthority = await tx.instrumentAuthority.findUnique({
        where: { id: grant.issuerAuthorityId }, include: { holderParty: true },
      });
      const acceptorAuthority = await tx.instrumentAuthority.findUnique({
        where: { id: grant.acceptorAuthorityId }, include: { holderParty: true },
      });
      const issuerParty = issuerAuthority?.holderParty;
      const acceptorParty = acceptorAuthority?.holderParty;
      const contract = findIndividualDelegationContract(delegatedAuthority.authorityKey);
      if (!contract || !issuerAuthority || !issuerParty?.userId || !acceptorAuthority || !acceptorParty?.userId ||
          issuerParty.userId !== grant.issuerUserId || acceptorParty.userId !== grant.acceptorUserId ||
          [issuerParty.userId, acceptorParty.userId, grant.recipientUserId].includes(registrar)) {
        throw new Error("INDEPENDENT_GOVERNING_ROOT_UNQUALIFIED");
      }

      const existing = await tx.instrumentDelegationAcceptance.findUnique({
        where: { delegatedAuthorityId: id },
        include: { instrument: true, delegatedAuthority: true, holder: true, issuerAuthority: true,
          issuerParty: true, acceptorAuthority: true, acceptorParty: true, evidence: true },
      });
      const candidate: Snapshot = {
        id: "", createdAt: now, instrument: delegatedAuthority.instrument,
        instrumentId: delegatedAuthority.instrumentId, delegatedAuthorityId: id,
        delegatedAuthority, holder: delegatedAuthority.holderParty, holderPartyId: delegatedAuthority.holderParty.id,
        recipientUserId: grant.recipientUserId, issuerAuthority, issuerAuthorityId: issuerAuthority.id,
        issuerParty, issuerPartyId: issuerParty.id, issuerUserId: issuerParty.userId,
        acceptorAuthority, acceptorAuthorityId: acceptorAuthority.id, acceptorParty,
        acceptorPartyId: acceptorParty.id, acceptedByUserId: acceptorParty.userId,
        evidence, evidenceId, evidenceContentHash: evidence.contentHash, contractVersion: contract.contractVersion,
        action: contract.action, resourceReference: contract.resourceReference, capability: contract.capability,
        issuedAt: new Date(grant.issuedAt), acceptedAt: new Date(grant.acceptedAt),
        effectiveAt: new Date(grant.effectiveAt), expiresAt: grant.expiresAt ? new Date(grant.expiresAt) : null,
        withdrawnAt: null, withdrawnByUserId: null, withdrawalAuthorityId: null, withdrawalPartyId: null,
        withdrawalEvidenceId: null, withdrawalEvidenceHash: null, withdrawalMode: null, withdrawalReason: null,
      };
      const plan = planIndividualDelegationAcceptance(candidate, existing, now);
      if (plan.kind === "REPLAY") {
        results.push({ id: plan.id, created: false });
        continue;
      }
      const row = await tx.instrumentDelegationAcceptance.create({ data: plan.data });
      await tx.domainEvent.create({
        data: mapDelegationAcceptedEvent(row.id, plan.data, { actorUserId: registrar, recordedAt: now }),
      });
      results.push({ id: row.id, created: true });
    }
    return results;
  }, { isolationLevel: "Serializable" });
}
