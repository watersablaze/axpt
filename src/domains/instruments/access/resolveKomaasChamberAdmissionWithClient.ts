import type { PrismaClient } from "@prisma/client";
import { resolveIndividualDelegationAcceptanceWithClient } from "./resolveIndividualDelegationAcceptanceWithClient";
import { INDIVIDUAL_DELEGATION_ACCEPTANCE_V1 as ENTRY } from "./individualDelegationAcceptanceContract";
import {
  KOMAAS_DELEGATION_ACKNOWLEDGEMENT,
  matchKomaasDelegationAcknowledgement,
} from "./matchKomaasDelegationAcknowledgement";

export type KomaasAdmissionClient = Pick<PrismaClient, "institutionalInstrument" | "instrumentAuthority" | "instrumentEvidence" | "instrumentDelegationAcceptance" | "domainEvent">;
export type KomaasAdmissionResult = { allowed: boolean; reason: string; acknowledgementDelegationId?: string };
const deny = (reason: string): KomaasAdmissionResult => ({ allowed: false, reason });
const filled = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.trim() === v;

/** Read-side prequalification only. No positive admission until canonical acceptance and issuer competence are qualified. */
export async function resolveKomaasChamberAdmissionWithClient({client,userId,now=new Date()}: {client: KomaasAdmissionClient; userId: string; now?: Date}): Promise<KomaasAdmissionResult> {
  if (!filled(userId) || !(now instanceof Date) || !Number.isFinite(now.getTime())) return deny("INVALID_IDENTITY");
  const instrument = await client.institutionalInstrument.findUnique({where:{reference:"KG-FWI-PA-2026-001"},select:{id:true,kind:true,status:true}});
  if (!instrument || instrument.kind !== "COOPERATION_FRAMEWORK" || !["EXECUTED","ACTIVE"].includes(instrument.status)) return deny("INSTRUMENT_INELIGIBLE");
  const rows = await client.instrumentAuthority.findMany({where:{instrumentId:instrument.id,authorityKey:"KOMAAS_CHAMBER_ENTRY_V1",holderParty:{is:{userId}}},include:{holderParty:true}});
  if (rows.length !== 1) return deny("MISSING_OR_CONFLICTING_AUTHORITY");
  const a = rows[0];
  if (a.instrumentId !== instrument.id || a.authorityKey !== "KOMAAS_CHAMBER_ENTRY_V1" || a.action !== "ENTER_KOMAAS_CHAMBER" || a.authorityClass !== "DELEGATED" || !a.holderPartyId || a.holderParty?.id !== a.holderPartyId || a.holderParty.instrumentId !== instrument.id || a.holderParty.userId !== userId) return deny("AUTHORITY_MISMATCH");
  if (a.revokedAt !== null || !(a.effectiveAt instanceof Date) || !Number.isFinite(a.effectiveAt.getTime()) || a.effectiveAt > now || (a.expiresAt !== null && (!(a.expiresAt instanceof Date) || !Number.isFinite(a.expiresAt.getTime()) || a.expiresAt <= now))) return deny("AUTHORITY_INEFFECTIVE");
  const raw = a.conditions;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return deny("CONDITIONS_INVALID");
  const c = raw as Record<string, unknown>;
  const keys = ["contract","resource","capability","individualUserId","individualEligibilityEvidenceId","holderPartyId","instrumentId"];
  if (Object.keys(c).length !== keys.length || keys.some(k=>!Object.prototype.hasOwnProperty.call(c,k)) || c.contract !== "KOMAAS_CHAMBER_ENTRY_V1" || c.resource !== "/chambers/komaas" || c.capability !== "VIEW" || c.individualUserId !== userId || c.holderPartyId !== a.holderPartyId || c.instrumentId !== instrument.id || !filled(c.individualEligibilityEvidenceId)) return deny("CONDITIONS_INVALID");
  const evidence = await client.instrumentEvidence.findUnique({where:{id:c.individualEligibilityEvidenceId}});
  if (!evidence || evidence.instrumentId !== instrument.id || evidence.subjectType !== "AUTHORITY" || evidence.subjectId !== a.id || !filled(evidence.contentHash) || !/^[0-9a-f]{64}$/.test(evidence.contentHash) || !(evidence.recordedAt instanceof Date) || !Number.isFinite(evidence.recordedAt.getTime()) || evidence.recordedAt > now) return deny("EVIDENCE_MISMATCH");
  const acceptance = await resolveIndividualDelegationAcceptanceWithClient({
    client, delegatedAuthorityId: a.id, recipientUserId: userId,
    authorityKey: ENTRY.authorityKey, now,
  });
  if (!acceptance.allowed) return deny(acceptance.reason);
  if (process.env.KOMAAS_CHAMBER_ADMISSION_ENABLED !== "true") {
    return deny("CHAMBER_ADMISSION_ACTIVATION_WITHHELD");
  }
  const events = await client.domainEvent.findMany({
    where: {
      streamType: KOMAAS_DELEGATION_ACKNOWLEDGEMENT.streamType,
      streamId: a.id,
      eventType: KOMAAS_DELEGATION_ACKNOWLEDGEMENT.eventType,
    },
    select: {
      streamType: true, streamId: true, eventType: true, eventVersion: true,
      payload: true, metadata: true, occurredAt: true,
    },
    take: 2,
  });
  if (events.length === 0) {
    return { allowed: false, reason: "CHAMBER_ACKNOWLEDGEMENT_REQUIRED", acknowledgementDelegationId: a.id };
  }
  if (!matchKomaasDelegationAcknowledgement(events, {
    id: a.id, recipientUserId: userId, issuedAt: acceptance.issuedAt,
  }, now)) return deny("CHAMBER_ACKNOWLEDGEMENT_UNQUALIFIED");

  return { allowed: true, reason: "CHAMBER_ADMISSION_QUALIFIED" };
}
