import { readFoundationalDelegationDecision } from "./foundationalDelegationDecision";
import type { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import { findIndividualDelegationContract, INDIVIDUAL_DELEGATION_ACCEPTANCE_V1 as ENTRY, INDIVIDUAL_LOE_NOMINATION_V1 as NOMINATION } from "./individualDelegationAcceptanceContract";

const include = { instrument: true, delegatedAuthority: true, holder: true,
  issuerAuthority: true, issuerParty: true, acceptorAuthority: true, acceptorParty: true,
  evidence: true } as const;
type Acceptance = Prisma.InstrumentDelegationAcceptanceGetPayload<{include: typeof include}>;
type Contract = typeof ENTRY | typeof NOMINATION;
type Client = Pick<PrismaClient, "instrumentDelegationAcceptance">;
const valid = (d: Date) => d instanceof Date && Number.isFinite(d.getTime());
const filled = (s: unknown): s is string => typeof s === "string" && s.length > 0 && s.trim() === s;
const hash = (s: unknown) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
const active = (a: Acceptance["delegatedAuthority"], at: Date) => valid(a.effectiveAt) && a.effectiveAt <= at && a.revokedAt === null && (a.expiresAt === null || valid(a.expiresAt) && a.expiresAt > at);
const deny = (reason: string) => ({allowed: false as const, reason});

/** Structural prequalification only. A matching row is NOT an authenticated governing root. */
export function inspectIndividualDelegationAcceptance(row: Acceptance, input: {delegatedAuthorityId: string; recipientUserId: string; authorityKey: Contract["authorityKey"]; now: Date}): {qualified: boolean; reason: string} {
  const reject = (reason: string) => ({qualified:false,reason});
  const {now} = input;
  const c = findIndividualDelegationContract(input.authorityKey);
  if (!c || !valid(now) || !filled(input.delegatedAuthorityId) || !filled(input.recipientUserId)) return reject("INVALID_INPUT");
  const a = row.delegatedAuthority, i = row.instrument;
  if (i.id !== row.instrumentId || i.reference !== c.instrumentReference || i.kind !== "COOPERATION_FRAMEWORK" || !["EXECUTED","ACTIVE"].includes(i.status)) return reject("INSTRUMENT_MISMATCH");
  if (row.delegatedAuthorityId !== input.delegatedAuthorityId || a.id !== row.delegatedAuthorityId || a.instrumentId !== i.id || a.authorityKey !== c.authorityKey || a.authorityClass !== c.authorityClass || a.action !== c.action || row.contractVersion !== c.contractVersion || row.action !== c.action || row.resourceReference !== c.resourceReference || row.capability !== c.capability) return reject("CONTRACT_MISMATCH");
  if (row.recipientUserId !== input.recipientUserId || row.holder.id !== row.holderPartyId || row.holder.instrumentId !== i.id || row.holder.userId !== row.recipientUserId || a.holderPartyId !== row.holderPartyId) return reject("HOLDER_MISMATCH");
  const conditions = {contract:c.authorityKey,resource:c.resourceReference,capability:c.capability,individualUserId:row.recipientUserId,individualEligibilityEvidenceId:row.evidenceId,holderPartyId:row.holderPartyId,instrumentId:i.id};
  const raw = a.conditions;
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length !== Object.keys(conditions).length || Object.entries(conditions).some(([k,v])=>!Object.prototype.hasOwnProperty.call(raw,k) || (raw as Record<string,unknown>)[k] !== v)) return reject("CONDITIONS_MISMATCH");
  if (![row.issuedAt,row.acceptedAt,row.effectiveAt].every(valid) || row.issuedAt > row.acceptedAt || row.acceptedAt > row.effectiveAt || row.effectiveAt > now || (row.expiresAt !== null && (!valid(row.expiresAt) || row.expiresAt <= now)) || !active(a,now)) return reject("TEMPORAL_INELIGIBLE");
  if ([row.withdrawnAt,row.withdrawnByUserId,row.withdrawalAuthorityId,row.withdrawalPartyId,row.withdrawalEvidenceId,row.withdrawalEvidenceHash,row.withdrawalMode,row.withdrawalReason].some(v=>v!==null)) return reject("WITHDRAWN_OR_INCONSISTENT");
  if (
    new Set([a.id, row.issuerAuthorityId, row.acceptorAuthorityId]).size !== 3 ||
    new Set([row.recipientUserId, row.issuerUserId, row.acceptedByUserId]).size !== 3
  ) return reject("CIRCULAR_OR_NONINDEPENDENT");
  for (const [root,party,id,partyId,userId,action,at] of [
    [row.issuerAuthority,row.issuerParty,row.issuerAuthorityId,row.issuerPartyId,row.issuerUserId,c.governingActions.issue,row.issuedAt],
    [row.acceptorAuthority,row.acceptorParty,row.acceptorAuthorityId,row.acceptorPartyId,row.acceptedByUserId,c.governingActions.accept,row.acceptedAt],
  ] as const) {
    if (root.id!==id || root.instrumentId!==i.id || root.holderPartyId!==partyId || party.id!==partyId || party.instrumentId!==i.id || party.userId!==userId || root.action!==action || root.authorityClass==="PROHIBITED" || !active(root,at) || !active(root,now) || !valid(root.createdAt) || root.createdAt>at) return reject("GOVERNING_LINEAGE_MISMATCH");
  }
  if (a.createdByUserId!==row.issuerUserId || row.evidence.id!==row.evidenceId || row.evidence.instrumentId!==i.id || row.evidence.subjectType!=="AUTHORITY" || row.evidence.subjectId!==a.id || !hash(row.evidenceContentHash) || row.evidence.contentHash!==row.evidenceContentHash || !valid(row.evidence.recordedAt) || row.evidence.recordedAt>row.acceptedAt) return reject("EVIDENCE_MISMATCH");
  return {qualified:true,reason:"STRUCTURAL_MATCH_ONLY"};
}

type DelegationAcceptanceDecision =
  | ReturnType<typeof deny>
  | { allowed: true; issuedAt: Date };

/** Revalidate persisted acceptance against the independently pinned decision. */
export async function resolveIndividualDelegationAcceptanceWithClient(input: {client: Client; delegatedAuthorityId: string; recipientUserId: string; authorityKey: Contract["authorityKey"]; now?: Date}): Promise<DelegationAcceptanceDecision> {
  const now = input.now ?? new Date();
  if (!valid(now) || !filled(input.delegatedAuthorityId) || !filled(input.recipientUserId)) return deny("INVALID_INPUT");
  if (input.authorityKey !== ENTRY.authorityKey && input.authorityKey !== NOMINATION.authorityKey) return deny("INVALID_CONTRACT");
  const row = await input.client.instrumentDelegationAcceptance.findUnique({where:{delegatedAuthorityId:input.delegatedAuthorityId},include});
  if (!row) return deny("ACCEPTANCE_ABSENT");
  const result = inspectIndividualDelegationAcceptance(row,{...input,now});
  if (!result.qualified) return deny(result.reason);
  const approved = readFoundationalDelegationDecision(row.evidence, row.delegatedAuthorityId);
  const grant = approved?.grant;
  if (!grant || grant.recipientUserId !== row.recipientUserId ||
      grant.instrumentId !== row.instrumentId || grant.authorityKey !== row.delegatedAuthority.authorityKey ||
      grant.holderPartyId !== row.holderPartyId || grant.evidenceId !== row.evidenceId ||
      grant.issuerUserId !== row.issuerUserId || grant.acceptorUserId !== row.acceptedByUserId ||
      grant.issuerAuthorityId !== row.issuerAuthorityId || grant.acceptorAuthorityId !== row.acceptorAuthorityId ||
      grant.issuedAt !== row.issuedAt.toISOString() || grant.acceptedAt !== row.acceptedAt.toISOString() ||
      grant.effectiveAt !== row.effectiveAt.toISOString() ||
      grant.expiresAt !== (row.expiresAt?.toISOString() ?? null)) {
    return deny("INDEPENDENT_GOVERNING_ROOT_UNQUALIFIED");
  }
  return { allowed: true, issuedAt: row.issuedAt };
}
