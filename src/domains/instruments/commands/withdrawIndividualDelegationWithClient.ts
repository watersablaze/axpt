import { createHash } from "node:crypto";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { getSessionFromCookie } from "@/lib/auth/session";
import { readFoundationalDelegationDecision } from "../access/foundationalDelegationDecision";
import { findIndividualDelegationContract } from "../access/individualDelegationAcceptanceContract";
import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import type { inspectIndividualDelegationAcceptance } from "../access/resolveIndividualDelegationAcceptanceWithClient";
import { INSTRUMENT_EVENT_TYPE } from "../eventTypes";
import { INSTITUTIONAL_INSTRUMENT_STREAM_TYPE } from "../stream";

type Snapshot = Parameters<typeof inspectIndividualDelegationAcceptance>[0];
type Withdrawal = Pick<Snapshot,"withdrawnAt"|"withdrawnByUserId"|"withdrawalAuthorityId"|"withdrawalPartyId"|"withdrawalEvidenceId"|"withdrawalEvidenceHash"|"withdrawalMode"|"withdrawalReason">;
type Context = {acceptanceId:string; actorUserId:string; authority:Snapshot["issuerAuthority"]; party:Snapshot["issuerParty"]; evidence:Snapshot["evidence"]; reason:string; now:Date};
const valid = (d:Date)=>d instanceof Date && Number.isFinite(d.getTime());
const filled = (v:unknown):v is string=>typeof v==='string' && v.trim()===v && v.length>0;
/** Pure structural mapping only: no root or authenticated actor is established here. */
export function planIndividualDelegationWithdrawal(row:Snapshot,c:Context) {
  const {authority:a,party:p,evidence:e,now}=c;
  if (!filled(c.acceptanceId)||row.id!==c.acceptanceId||!filled(c.actorUserId)||!filled(c.reason)||!valid(now)||!valid(row.acceptedAt)||now<row.acceptedAt) throw new Error("WITHDRAWAL_INPUT_MISMATCH");
  const contract = findIndividualDelegationContract(row.delegatedAuthority.authorityKey);
  if (
    !contract ||
    row.instrument.id !== row.instrumentId ||
    row.instrument.reference !== contract.instrumentReference ||
    row.delegatedAuthority.instrumentId !== row.instrumentId ||
    row.delegatedAuthority.id !== row.delegatedAuthorityId ||
    row.delegatedAuthority.authorityClass !== contract.authorityClass ||
    row.delegatedAuthority.action !== contract.action ||
    row.contractVersion !== contract.contractVersion ||
    row.action !== contract.action ||
    row.resourceReference !== contract.resourceReference ||
    row.capability !== contract.capability
  ) throw new Error("WITHDRAWAL_LINEAGE_MISMATCH");
  if (!filled(a.id)||a.id===row.delegatedAuthorityId||a.instrumentId!==row.instrumentId||a.holderPartyId!==p.id||p.instrumentId!==row.instrumentId||p.userId!==c.actorUserId||a.action!==contract.governingActions.withdraw||a.authorityClass==="PROHIBITED"||a.revokedAt!==null||!valid(a.effectiveAt)||a.effectiveAt>now||!valid(a.createdAt)||a.createdAt>now||(a.expiresAt!==null&&(!valid(a.expiresAt)||a.expiresAt<=now))) throw new Error("WITHDRAWAL_COMPETENCE_UNQUALIFIED");
  // Proposed evidence subject: exact delegated authority, not generic instrument evidence.
  if (!filled(e.id)||e.id===row.evidenceId||e.instrumentId!==row.instrumentId||e.subjectType!=="AUTHORITY"||e.subjectId!==row.delegatedAuthorityId||typeof e.contentHash!=="string"||!/^[0-9a-f]{64}$/.test(e.contentHash)||!valid(e.recordedAt)||e.recordedAt<row.acceptedAt||e.recordedAt>now) throw new Error("WITHDRAWAL_EVIDENCE_MISMATCH");
  const data:Withdrawal={withdrawnAt:now,withdrawnByUserId:c.actorUserId,withdrawalAuthorityId:a.id,withdrawalPartyId:p.id,withdrawalEvidenceId:e.id,withdrawalEvidenceHash:e.contentHash,withdrawalMode:"INSTITUTIONAL",withdrawalReason:c.reason};
  // Terminal: do not rewrite a prior withdrawal, even on identical replay.
  if (Object.keys(data).some(k=>row[k as keyof Withdrawal]!==null)) throw new Error("WITHDRAWAL_TERMINAL_OR_INCONSISTENT");
  return data;
}
/** Pure projection of the exact terminal mutation; not a committed receipt. */
export function mapDelegationWithdrawnEvent(row: Snapshot, data: ReturnType<typeof planIndividualDelegationWithdrawal>) {
  return {
    streamType: INSTITUTIONAL_INSTRUMENT_STREAM_TYPE,
    streamId: row.instrumentId,
    eventType: INSTRUMENT_EVENT_TYPE.INSTRUMENT_DELEGATION_WITHDRAWN,
    payload: { acceptanceId: row.id, delegatedAuthorityId: row.delegatedAuthorityId,
      withdrawalAuthorityId: data.withdrawalAuthorityId, withdrawalPartyId: data.withdrawalPartyId,
      withdrawalEvidenceId: data.withdrawalEvidenceId, withdrawalEvidenceHash: data.withdrawalEvidenceHash,
      withdrawalMode: data.withdrawalMode, withdrawalReason: data.withdrawalReason,
      withdrawnAt: data.withdrawnAt!.toISOString() },
    metadata: { actorUserId: data.withdrawnByUserId, source: "instrument.command.withdraw-individual-delegation" },
    occurredAt: data.withdrawnAt!,
  };
}
/** Execute an exact, documentary withdrawal as the authenticated institutional actor. */
export async function withdrawIndividualDelegationWithClient(input: {
  client: Pick<PrismaClient, "$transaction">;
  acceptanceId: string;
  authorityId: string;
  evidenceId: string;
  reason: string;
}): Promise<{ id: string; withdrawn: true }> {
  const pin = process.env.KOMAAS_FOUNDATIONAL_WITHDRAWAL_SHA256;
  if (!pin || !/^[a-f0-9]{64}$/.test(pin)) {
    throw new Error("INDEPENDENT_GOVERNING_ROOT_UNQUALIFIED");
  }

  const { client, acceptanceId, authorityId, evidenceId, reason } = input;
  if (![acceptanceId, authorityId, evidenceId, reason].every(filled) || reason.length > 500) {
    throw new Error("WITHDRAWAL_INPUT_MISMATCH");
  }
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal ||
      principal.sessionId !== session.persistedSessionId || principal.userId !== session.userId) {
    throw new Error("WITHDRAWAL_SESSION_UNQUALIFIED");
  }
  const actorUserId = principal.userId;
  const sessionId = session.persistedSessionId;

  return client.$transaction(async (tx: Prisma.TransactionClient) => {
    const now = new Date();
    const activeSession = await tx.session.findFirst({
      where: {
        id: sessionId, userId: actorUserId, status: "active", invalidatedAt: null,
        endedAt: null, expiresAt: { gt: now },
      },
      select: { id: true },
    });
    if (!activeSession) throw new Error("WITHDRAWAL_SESSION_UNQUALIFIED");

    const row = await tx.instrumentDelegationAcceptance.findUnique({
      where: { id: acceptanceId },
      include: {
        instrument: true, delegatedAuthority: true, holder: true, issuerAuthority: true,
        issuerParty: true, acceptorAuthority: true, acceptorParty: true, evidence: true,
      },
    });
    const authority = await tx.instrumentAuthority.findUnique({
      where: { id: authorityId }, include: { holderParty: true },
    });
    const evidence = await tx.instrumentEvidence.findUnique({ where: { id: evidenceId } });
    if (!row || !authority?.holderParty || !evidence ||
        evidence.contentHash !== pin ||
        !readFoundationalDelegationDecision(row.evidence, row.delegatedAuthorityId)) {
      throw new Error("INDEPENDENT_GOVERNING_ROOT_UNQUALIFIED");
    }

    // The digest is taken over this exact ordered tuple from the approved withdrawal record.
    const decision = JSON.stringify([
      "KOMAAS_FOUNDATIONAL_WITHDRAWAL_V1", row.instrument.reference, row.instrumentId,
      row.id, row.delegatedAuthorityId, row.recipientUserId, authority.id,
      authority.holderParty.id, actorUserId, evidence.id, reason,
    ]);
    if (createHash("sha256").update(decision, "utf8").digest("hex") !== pin) {
      throw new Error("INDEPENDENT_GOVERNING_ROOT_UNQUALIFIED");
    }

    const data = planIndividualDelegationWithdrawal(row, {
      acceptanceId, actorUserId, authority, party: authority.holderParty, evidence, reason, now,
    });
    const result = await tx.instrumentDelegationAcceptance.updateMany({
      where: { id: row.id, delegatedAuthorityId: row.delegatedAuthorityId, withdrawnAt: null },
      data,
    });
    if (result.count !== 1) throw new Error("WITHDRAWAL_CONCURRENT_CONFLICT");
    await tx.domainEvent.create({ data: mapDelegationWithdrawnEvent(row, data) });
    return { id: row.id, withdrawn: true };
  }, { isolationLevel: "Serializable" });
}
