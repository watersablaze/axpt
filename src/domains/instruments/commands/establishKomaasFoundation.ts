import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { PrismaClient } from '@prisma/client';
import type { Prisma } from '@axpt/source-authority-join';
import { getPrincipal } from '@/domains/auth/getPrincipal';
import { PERMISSIONS } from '@/domains/auth/permissions';
import { getSessionFromCookie } from '@/lib/auth/session';
import { readFoundationalDelegationDecision } from '../access/foundationalDelegationDecision';
import { findIndividualDelegationContract } from '../access/individualDelegationAcceptanceContract';
import { INSTRUMENT_EVENT_TYPE as EVT } from '../eventTypes';
import { INSTITUTIONAL_INSTRUMENT_STREAM_TYPE as STREAM } from '../stream';

const REF = 'KG-FWI-PA-2026-001';
const hex = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const id = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.trim() === s && s.length <= 128;
const record = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
function fail(s: string): never { throw new Error(`KOMAAS_ESTABLISHMENT_${s}`); }

type Grant = {
  delegatedAuthorityId: string; instrumentId: string; authorityKey: string;
  holderPartyId: string; issuerUserId: string; acceptorUserId: string;
  evidenceId: string; issuerAuthorityId: string; acceptorAuthorityId: string;
  recipientUserId: string; issuedAt: string; acceptedAt: string;
  effectiveAt: string; expiresAt: string | null;
};
type Decision = { version: 1; instrumentReference: string; registrarUserId: string; grants: Grant[] };
export type EstablishmentInput = {
  decisionDocument: string;
  agreementSha256: string;
  approvalsDocument: string;
};
const date = (s: string) => new Date(s);
function stamped(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const d = new Date(s);
  return Number.isFinite(d.getTime()) && d.toISOString() === s;
}

/** Structural preparation; neither this function nor request input authenticates consent. */
export function inspectFoundationInput(input: EstablishmentInput, registrar: string, now: Date) {
  if (!id(registrar) || !record(input) || typeof input.decisionDocument !== 'string' ||
      input.decisionDocument.length > 16000 || !hex(input.agreementSha256) ||
      typeof input.approvalsDocument !== 'string' || input.approvalsDocument.length > 16000) fail('INPUT_INVALID');
  const pin = process.env.KOMAAS_FOUNDATIONAL_DECISION_SHA256;
  const agreementPin = process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256;
  const approvalsPin = process.env.KOMAAS_FOUNDATIONAL_APPROVALS_SHA256;
  if (!hex(pin) || !hex(agreementPin) || !hex(approvalsPin) ||
      sha(input.decisionDocument) !== pin || input.agreementSha256 !== agreementPin ||
      sha(input.approvalsDocument) !== approvalsPin) fail('CUSTODY_NOT_APPROVED');
  let d: unknown;
  try { d = JSON.parse(input.decisionDocument); } catch { fail('DECISION_INVALID'); }
  if (!record(d)) fail('DECISION_MISMATCH');
  if (d.version !== 1 || d.instrumentReference !== REF ||
      d.registrarUserId !== registrar || !Array.isArray(d.grants) || d.grants.length !== 3) fail('DECISION_MISMATCH');
  const grants = d.grants as Grant[];
  const authKeys = grants.map(g => g?.authorityKey).sort();
  if (JSON.stringify(authKeys) !== JSON.stringify(['KOMAAS_CHAMBER_ENTRY_V1','KOMAAS_CHAMBER_ENTRY_V1','KOMAAS_LOE_NOMINATION_V1'])) fail('GRANT_CONTRACTS_MISMATCH');
  const instrumentId = grants[0].instrumentId;
  const komana = grants.find(g => g.authorityKey === 'KOMAAS_LOE_NOMINATION_V1');
  const jamal = grants.find(g => g.authorityKey === 'KOMAAS_CHAMBER_ENTRY_V1' && g.recipientUserId !== komana?.recipientUserId);
  const komanaEntry = grants.find(g => g.authorityKey === 'KOMAAS_CHAMBER_ENTRY_V1' && g.recipientUserId === komana?.recipientUserId);
  if (!komana || !jamal || !komanaEntry) fail('INSTITUTIONAL_ROLES_MISMATCH');
  if (!id(instrumentId) || !id(komana.recipientUserId) || !id(jamal.recipientUserId) ||
      komana.recipientUserId === jamal.recipientUserId || komana.issuerUserId !== jamal.recipientUserId ||
      komanaEntry.issuerUserId !== jamal.recipientUserId || jamal.issuerUserId !== komana.recipientUserId ||
      komana.acceptorUserId !== jamal.acceptorUserId || komanaEntry.acceptorUserId !== jamal.acceptorUserId ||
      new Set([komana.recipientUserId,jamal.recipientUserId,komana.acceptorUserId,registrar]).size !== 4) fail('INSTITUTIONAL_ROLES_MISMATCH');
  for (const field of ['delegatedAuthorityId','evidenceId'] as const) {
    if (new Set(grants.map(g => g[field])).size !== 3) fail('DUPLICATE_GRANT_IDENTIFIER');
  }
  const parties = new Map<string, string>();
  const recipientParties = new Map<string, string>();
  const rootActions = new Map<string, {userId: string; action: string}>();
  for (const g of grants) {
    const contract = findIndividualDelegationContract(g.authorityKey);
    if (!contract) fail('GRANT_INVALID');
    if (![g.delegatedAuthorityId,g.instrumentId,g.holderPartyId,g.issuerUserId,g.acceptorUserId,
         g.evidenceId,g.issuerAuthorityId,g.acceptorAuthorityId,g.recipientUserId].every(id) ||
        g.instrumentId !== instrumentId || ![g.issuedAt,g.acceptedAt,g.effectiveAt].every(stamped) ||
        !(g.expiresAt === null || stamped(g.expiresAt))) fail('GRANT_INVALID');
    if (g.recipientUserId === g.issuerUserId || g.recipientUserId === g.acceptorUserId ||
        g.issuerUserId === g.acceptorUserId || [g.recipientUserId,g.issuerUserId,g.acceptorUserId].includes(registrar) ||
        new Set([g.delegatedAuthorityId,g.issuerAuthorityId,g.acceptorAuthorityId]).size !== 3) fail('INDEPENDENCE_VIOLATION');
    if (g.issuerUserId !== (g.recipientUserId === komana.recipientUserId ? jamal.recipientUserId : komana.recipientUserId) ||
        g.acceptorUserId !== komana.acceptorUserId) fail('APPOINTMENT_MISMATCH');
    if (date(g.acceptedAt) < date(g.issuedAt) ||
        date(g.effectiveAt) < date(g.acceptedAt) || (g.expiresAt && date(g.expiresAt) <= date(g.effectiveAt))) fail('GRANT_TIME_INVALID');
    const p = parties.get(g.holderPartyId);
    if (p && p !== g.recipientUserId) fail('PARTY_ID_CONFLICT');
    parties.set(g.holderPartyId,g.recipientUserId);
    const holder = recipientParties.get(g.recipientUserId);
    if (holder && holder !== g.holderPartyId) fail('RECIPIENT_PARTY_CONFLICT');
    recipientParties.set(g.recipientUserId,g.holderPartyId);
    for (const [key,userId,action] of [
      [g.issuerAuthorityId,g.issuerUserId,contract.governingActions.issue],
      [g.acceptorAuthorityId,g.acceptorUserId,contract.governingActions.accept],
    ]) {
      const existing = rootActions.get(key);
      if (existing && (existing.userId !== userId || existing.action !== action)) fail('ROOT_ID_CONFLICT');
      rootActions.set(key,{userId,action});
    }
  }
  // The pinned approval packet records the three institutional acts. Its
  // signatures/consents must be independently examined BEFORE the pin is set.
  let approval: unknown;
  try { approval = JSON.parse(input.approvalsDocument); } catch { fail('APPROVAL_PACKET_INVALID'); }
  if (!record(approval)) fail('APPROVAL_PACKET_MISMATCH');
  if (approval.instrumentReference !== REF ||
      approval.decisionSha256 !== pin || approval.agreementSha256 !== agreementPin ||
      !Array.isArray(approval.issuerApprovals) || approval.issuerApprovals.length !== 2 ||
      !record(approval.acceptorApproval)) fail('APPROVAL_PACKET_MISMATCH');
  const issuerApprovals: unknown[] = approval.issuerApprovals;
  const acceptorApproval: unknown = approval.acceptorApproval;
  const signed = (v: unknown, expected: string) => record(v) && v.userId === expected &&
    hex(v.signatureEvidenceSha256) && stamped(v.approvedAt);
  if (!signed(acceptorApproval,komana.acceptorUserId) ||
      ![komana.recipientUserId,jamal.recipientUserId].every(userId =>
        issuerApprovals.some(v => signed(v,userId))) ||
      issuerApprovals.some(v => !record(v)) ||
      new Set(issuerApprovals.map(v => (v as Record<string,unknown>).userId)).size !== 2) fail('INSTITUTIONAL_APPROVALS_MISSING');
  const dates = [acceptorApproval,...issuerApprovals].map(v=>date((v as {approvedAt:string}).approvedAt));
  if (dates.some(x=>x>now)) fail('APPROVAL_NOT_YET_RECORDED');
  const rootIDs = [...rootActions.keys()];
  if (new Set([...rootIDs,...grants.map(g=>g.delegatedAuthorityId)]).size !== rootIDs.length+3) fail('AUTHORITY_ID_COLLISION');
  return {decision:d as Decision,grants,instrumentId,komanaUserId:komana.recipientUserId,jamalUserId:jamal.recipientUserId,bobbyUserId:komana.acceptorUserId,parties,rootActions,decisionHash:pin,agreementHash:agreementPin,approvalsHash:approvalsPin};
}

/** Admission creation is one Serializable transaction; no production mutation outside this path. */
export async function establishKomaasFoundation(input: EstablishmentInput, client: Pick<PrismaClient, '$transaction'>) {
  if (process.env.KOMAAS_FOUNDATIONAL_ESTABLISHMENT_ENABLED !== 'true') fail('DISABLED');
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal) fail('UNAUTHORIZED');
  if (principal.userId !== session.userId ||
      principal.sessionId !== session.persistedSessionId || !principal.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH)) fail('UNAUTHORIZED');
  const registrar = principal.userId;
  const sessionId = session.persistedSessionId;
  return client.$transaction(async (tx: Prisma.TransactionClient) => {
    const now = new Date();
    const active = await tx.session.findFirst({where:{id:sessionId,userId:registrar,status:'active',endedAt:null,invalidatedAt:null,expiresAt:{gt:now}},select:{id:true}});
    if (!active) fail('UNAUTHORIZED');
    const p = inspectFoundationInput(input,registrar,now);
    // Serializable isolation closes concurrent first-establishment races. Unique primary keys
    // protect the predetermined identities; conflicting retries abort the whole transaction.
    const existing = await tx.institutionalInstrument.findUnique({where:{reference:REF}});
    const priorProtected = existing ? await tx.instrumentAuthority.findMany({
      where:{instrumentId:p.instrumentId,authorityKey:{in:['KOMAAS_CHAMBER_ENTRY_V1','KOMAAS_LOE_NOMINATION_V1']}}
    }) : [];
    if (priorProtected.some(a=>!p.grants.some(g=>g.delegatedAuthorityId===a.id))) fail('EXISTING_PROTECTED_CONFLICT');
    if (priorProtected.length > 0 && priorProtected.length !== 3) fail('INCOMPLETE_PRIOR_ISSUANCE');
    if (priorProtected.length === 0 && p.grants.some(g=>date(g.issuedAt)<now)) fail('GRANT_ISSUANCE_TIME_ELAPSED');
    if (existing && (existing.id !== p.instrumentId || existing.kind !== 'COOPERATION_FRAMEWORK' ||
        !['EXECUTED','ACTIVE'].includes(existing.status))) fail('EXISTING_INSTRUMENT_CONFLICT');
    if (!existing) {
      await tx.institutionalInstrument.create({data:{id:p.instrumentId,reference:REF,kind:'COOPERATION_FRAMEWORK',title:'Komaas–French-Ward Partnership Agreement',status:'EXECUTED',createdByUserId:registrar}});
    }
    const people = await tx.user.findMany({where:{id:{in:[p.komanaUserId,p.jamalUserId,p.bobbyUserId]}},select:{id:true,name:true,displayName:true}});
    if (people.length !== 3) fail('USER_BINDINGS_MISSING');
    const byID = new Map(people.map(u=>[u.id,u]));
    // Bind all institutional individuals to the exact instrument, without generic grants.
    const userPartyId = new Map<string,string>();
    for (const g of p.grants) userPartyId.set(g.recipientUserId,g.holderPartyId);
    for (const idOfUser of [p.komanaUserId,p.jamalUserId,p.bobbyUserId]) {
      const requested = userPartyId.get(idOfUser);
      const existingParties = await tx.instrumentParty.findMany({where:{instrumentId:p.instrumentId,userId:idOfUser}});
      if (existingParties.length > 1) fail('PARTY_CONFLICT');
      if (requested && existingParties.some(x=>x.id !== requested)) fail('PARTY_CONFLICT');
      const partyId = requested || existingParties[0]?.id;
      if (partyId) userPartyId.set(idOfUser,partyId);
      // A root party not used as an individual grant holder is allocated here.
      if (!partyId) {
        const rootParty = await tx.instrumentParty.create({data:{instrumentId:p.instrumentId,userId:idOfUser,displayName:byID.get(idOfUser)?.displayName || byID.get(idOfUser)?.name || idOfUser,role:'PRINCIPAL'}});
        userPartyId.set(idOfUser,rootParty.id);
      } else if (!existingParties.length) {
        await tx.instrumentParty.create({data:{id:partyId,instrumentId:p.instrumentId,userId:idOfUser,displayName:byID.get(idOfUser)?.displayName || byID.get(idOfUser)?.name || idOfUser,role:'PRINCIPAL'}});
      }
    }
    if (userPartyId.get(p.bobbyUserId) === undefined) fail('ACCEPTOR_PARTY_MISSING');
    const emit = async (eventType:string,payload:object) => tx.domainEvent.create({data:{streamType:STREAM,streamId:p.instrumentId,eventType,payload,metadata:{actorUserId:registrar,source:'komaas.foundational-establishment',decisionHash:p.decisionHash},occurredAt:now}});
    if (!existing) await emit(EVT.INSTRUMENT_CREATED,{instrumentId:p.instrumentId,reference:REF});
    // The root issuer/acceptor competences are created only under the independently pinned
    // specific decision and institutional approval packet. No generic writer is weakened.
    for (const [authorityId,root] of p.rootActions) {
      const old = await tx.instrumentAuthority.findUnique({where:{id:authorityId}});
      if (old) {
        const conditions = old.conditions as Record<string,unknown> | null;
        if (old.instrumentId!==p.instrumentId || old.action!==root.action || old.holderPartyId!==userPartyId.get(root.userId) ||
            old.revokedAt!==null || old.authorityClass!=='RESERVED' || old.createdByUserId!==registrar ||
            !conditions || conditions.decisionHash!==p.decisionHash || conditions.approvalsHash!==p.approvalsHash ||
            old.effectiveAt>now || (old.expiresAt!==null && old.expiresAt<=now)) fail('ROOT_RETRY_CONFLICT');
      } else {
        await tx.instrumentAuthority.create({data:{id:authorityId,instrumentId:p.instrumentId,authorityKey:`KOMAAS_FOUNDATIONAL_${root.action}_V1`,title:`Approved foundational ${root.action}`,authorityClass:'RESERVED',holderPartyId:userPartyId.get(root.userId)!,action:root.action,createdByUserId:registrar,effectiveAt:now,conditions:{decisionHash:p.decisionHash,approvalsHash:p.approvalsHash}}});
        await emit(EVT.INSTRUMENT_AUTHORITY_RECORDED,{authorityId,authorityKey:`KOMAAS_FOUNDATIONAL_${root.action}_V1`,action:root.action,holderUserId:root.userId});
      }
    }
    // Documentary custody: hashes identify the independently examined originals,
    // never a client-supplied claim of signature validity.
    const documents: Array<readonly [string,string,string]> = [
      ['AGREEMENT',p.agreementHash,'Executed Komaas–French-Ward partnership agreement'],
      ['APPROVALS',p.approvalsHash,'Independently approved issuer and acceptor consents'],
    ];
    for (const [suffix,digest,title] of documents) {
      const evidenceId=`komaas-${suffix.toLowerCase()}-${digest.slice(0,32)}`;
      const old=await tx.instrumentEvidence.findUnique({where:{id:evidenceId}});
      if (old) {
        if (old.instrumentId!==p.instrumentId || old.contentHash!==digest || old.subjectType!=='INSTRUMENT' || old.subjectId!==p.instrumentId) fail('DOCUMENT_RETRY_CONFLICT');
      } else {
        await tx.instrumentEvidence.create({data:{id:evidenceId,instrumentId:p.instrumentId,evidenceType:'DOCUMENT',subjectType:'INSTRUMENT',subjectId:p.instrumentId,title,contentHash:digest,metadata:{reference:REF,decisionSha256:p.decisionHash,kind:suffix},recordedByUserId:registrar,recordedAt:now}});
        await emit(EVT.INSTRUMENT_EVIDENCE_RECORDED,{evidenceId,contentHash:digest,kind:suffix});
      }
    }
    // Decision evidence is bound to each authority, with pre-approved evidence IDs.
    for (const g of p.grants) {
      const contract = findIndividualDelegationContract(g.authorityKey)!;
      const conditions = {contract:contract.authorityKey,resource:contract.resourceReference,capability:contract.capability,individualUserId:g.recipientUserId,individualEligibilityEvidenceId:g.evidenceId,holderPartyId:g.holderPartyId,instrumentId:p.instrumentId};
      const oldAuthority = await tx.instrumentAuthority.findUnique({where:{id:g.delegatedAuthorityId}});
      if (oldAuthority) {
        if (oldAuthority.instrumentId!==p.instrumentId || oldAuthority.authorityKey!==g.authorityKey || oldAuthority.action!==contract.action ||
            oldAuthority.holderPartyId!==g.holderPartyId || oldAuthority.createdByUserId!==g.issuerUserId ||
            oldAuthority.revokedAt!==null || oldAuthority.authorityClass!=='DELEGATED' ||
            oldAuthority.effectiveAt.getTime()!==date(g.effectiveAt).getTime() ||
            (oldAuthority.expiresAt?.toISOString()??null)!==g.expiresAt ||
            !isDeepStrictEqual(oldAuthority.conditions,conditions)) fail('DELEGATION_RETRY_CONFLICT');
      } else {
        await tx.instrumentAuthority.create({data:{id:g.delegatedAuthorityId,instrumentId:p.instrumentId,authorityKey:g.authorityKey,title:g.authorityKey==='KOMAAS_CHAMBER_ENTRY_V1'?'Komaas Chamber entry':'Komaas LOE nomination',authorityClass:'DELEGATED',holderPartyId:g.holderPartyId,action:contract.action,conditions,createdByUserId:g.issuerUserId,effectiveAt:date(g.effectiveAt),expiresAt:g.expiresAt?date(g.expiresAt):null}});
        await emit(EVT.INSTRUMENT_AUTHORITY_RECORDED,{authorityId:g.delegatedAuthorityId,authorityKey:g.authorityKey,action:contract.action,holderUserId:g.recipientUserId,issuerUserId:g.issuerUserId,acceptorUserId:g.acceptorUserId});
      }
      const oldEvidence = await tx.instrumentEvidence.findUnique({where:{id:g.evidenceId}});
      if (oldEvidence) {
        if (oldEvidence.instrumentId!==p.instrumentId || oldEvidence.subjectType!=='AUTHORITY' || oldEvidence.subjectId!==g.delegatedAuthorityId || oldEvidence.contentHash!==p.decisionHash ||
            !readFoundationalDelegationDecision(oldEvidence,g.delegatedAuthorityId)) fail('EVIDENCE_RETRY_CONFLICT');
      } else {
        await tx.instrumentEvidence.create({data:{id:g.evidenceId,instrumentId:p.instrumentId,evidenceType:'ATTESTATION',subjectType:'AUTHORITY',subjectId:g.delegatedAuthorityId,title:'Approved foundational individual delegation decision',contentHash:p.decisionHash,metadata:{foundationalDelegationDecision:input.decisionDocument,agreementSha256:p.agreementHash,approvalsSha256:p.approvalsHash},recordedByUserId:registrar,recordedAt:now}});
        await emit(EVT.INSTRUMENT_EVIDENCE_RECORDED,{evidenceId:g.evidenceId,authorityId:g.delegatedAuthorityId,contentHash:p.decisionHash});
      }
    }
    // For retry, no missing root or evidence is tolerated when an accepted record exists.
    return {instrumentReference:REF,instrumentId:p.instrumentId,delegationIds:p.grants.map(g=>g.delegatedAuthorityId),decisionSha256:p.decisionHash,created:!existing};
  },{isolationLevel:'Serializable',timeout:15000});
}
