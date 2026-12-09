import "server-only";
import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { FRENCH_WARD_ACTION, resolveFrenchWardActionAuthorityWithClient } from "./governance/resolveFrenchWardActionAuthorityWithClient";
import { loadCurrentFrenchWardGoverningStandingWithClient } from "./governance/loadCurrentFrenchWardGoverningStandingWithClient";
import { PROFILE_DOCUMENT, parseProfileDocumentRelease, currentProfileDocumentRelease, type Release } from "./profileSupportingDocument";

export const DOCUMENT_AUTHORITY_KEY = "FW.PROFILE.DOCUMENT.DISCLOSURE";
export const DOCUMENT_ACTION = "DISCLOSE_SUPPORTING_DOCUMENT";
export const DOCUMENT_LOCK = `fw-profile-document:${PROFILE_DOCUMENT.reference}`;
export type DocumentAuthorityClient = Pick<PrismaClient, "institutionalInstrument" | "instrumentAuthority" | "instrumentEvidence" | "instrumentParty" | "frenchWardGoverningOfficer">;
export async function lockProfileDocument(tx: Pick<PrismaClient, "$queryRaw">) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${DOCUMENT_LOCK}, 0))::text`;
}

// Comparison ignores object key ordering, never array ordering or extra fields.
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const fields = value as Record<string, unknown>;
  return `{${Object.keys(fields).sort().map(k => `${JSON.stringify(k)}:${canonical(fields[k])}`).join(",")}}`;
}
export const exactDocumentMatch = (a: unknown, b: unknown) => canonical(a) === canonical(b);
export function releaseEvidence(d: Release) { return [d.holder, d.approval, d.admission, d.release]; }

export type DocumentAttribution = {
  holderUserId: string;
  approvingUserId: string;
  recordingUserId: string;
  evidenceOrigins: string[];
  evidenceRecorders: string[];
  operatorEntitlementReference: string;
};
function nonempty(value: unknown): value is string { return typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= 191; }
export function parseDocumentAttribution(value: unknown): DocumentAttribution | null {
  if (!value || typeof value !== "object") return null;
  const a = value as DocumentAttribution;
  if (![a.holderUserId, a.approvingUserId, a.recordingUserId, a.operatorEntitlementReference].every(nonempty) || a.holderUserId === a.approvingUserId ||
      !Array.isArray(a.evidenceOrigins) || a.evidenceOrigins.length !== 4 || !a.evidenceOrigins.every(nonempty) ||
      !Array.isArray(a.evidenceRecorders) || a.evidenceRecorders.length !== 4 || !a.evidenceRecorders.every(nonempty) ||
      a.evidenceOrigins[0] !== a.holderUserId || a.evidenceOrigins[1] !== a.approvingUserId) return null;
  return a;
}
export function documentEvidenceMetadata(d: Release, index: number, originUserId: string) {
  return { ...releaseEvidence(d)[index], documentReference: d.reference, documentVersion: d.version,
    profileReference: d.profileReference, profileVersion: d.profileVersion, byteLength: d.byteLength, originUserId };
}
// Holder identity is independent of governing standing/activity. The stable
// historic identity reference and exact instrument party must both correspond.
export async function matchesDocumentHolder(client: DocumentAuthorityClient, instrumentId: string, holderPartyId: string, holderUserId: string) {
  const party = await client.instrumentParty.findUnique({ where: { id: holderPartyId }, select: { instrumentId: true, userId: true } });
  if (!party || party.instrumentId !== instrumentId || party.userId !== holderUserId) return false;
  const standing = await loadCurrentFrenchWardGoverningStandingWithClient({ client, userId: holderUserId });
  return standing?.reference === "FW-GOV-001" && standing.userId === holderUserId;
}

export function documentFingerprint(value: unknown) {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

export const WITHDRAWAL_SLOTS = ["HOLDER_WITHDRAWAL", "INSTITUTIONAL_WITHDRAWAL"] as const;
export function documentEvidenceId(instrumentId: string, slot: string) {
  return "fw-profile-" + documentFingerprint([instrumentId, DOCUMENT_LOCK, PROFILE_DOCUMENT.version, slot]);
}

export async function hasDocumentWithdrawal(client: DocumentAuthorityClient, instrumentId: string) {
  // A version-level tombstone also blocks a stale release with a different digest.
  const rows = await client.instrumentEvidence.findMany({
    where: { id: { in: WITHDRAWAL_SLOTS.map(slot => documentEvidenceId(instrumentId, slot)) } },
    select: { id: true },
  });
  return rows.length > 0;
}

export function matchesRecordedDecision(
  row: Awaited<ReturnType<DocumentAuthorityClient["instrumentEvidence"]["findUnique"]>>,
  instrumentId: string, slot: string, origin: string, metadata: unknown, now: Date,
) {
  return !!row && row.id === documentEvidenceId(instrumentId, slot) &&
    row.instrumentId === instrumentId && row.subjectType === "INSTRUMENT" &&
    row.subjectId === instrumentId && row.evidenceType === "DOCUMENT" &&
    row.recordedByUserId === origin && row.recordedAt <= now &&
    row.contentHash === documentFingerprint(metadata) && exactDocumentMatch(row.metadata, metadata);
}

export function originatingDecisionMetadata(d: Release, index: number, origin: string, holderPartyId: string) {
  return { ...documentEvidenceMetadata(d, index, origin), holderPartyId, decisionHash: documentFingerprint(d) };
}

export async function resolveProfileDocumentAuthorityWithClient(client: DocumentAuthorityClient, d: Release, now = new Date()) {
  if (!parseProfileDocumentRelease(JSON.stringify(d), now.getTime())) return null;
  const instrument = await client.institutionalInstrument.findUnique({ where: { reference: PROFILE_DOCUMENT.reference }, select: { id: true, kind: true, status: true, currentVersion: true } });
  if (!instrument || instrument.kind !== "GENERAL" || instrument.status !== "ACTIVE" || instrument.currentVersion !== d.version) return null;
  if (await hasDocumentWithdrawal(client, instrument.id)) return null;
  const rows = await client.instrumentAuthority.findMany({ where: { instrumentId: instrument.id, authorityKey: DOCUMENT_AUTHORITY_KEY }, take: 2 });
  // Minimum release: no replacement/reissue semantics. Any duplicate or prior
  // revoked record denies; a stale writer cannot restore this version.
  if (rows.length !== 1) return null;
  const a = rows[0];
  if (a.action !== DOCUMENT_ACTION || a.authorityClass !== "RESERVED" || !a.holderPartyId || a.revokedAt !== null || !a.expiresAt || a.effectiveAt > now || a.expiresAt <= now || a.expiresAt <= a.effectiveAt) return null;
  if (releaseEvidence(d).some(e => a.effectiveAt.getTime() < Date.parse(e.effectiveAt) || a.expiresAt!.getTime() > Date.parse(e.expiresAt))) return null;
  const conditions = a.conditions as { release?: unknown; evidenceIds?: unknown; evidenceHashes?: unknown; attribution?: unknown } | null;
  if (!conditions || !Array.isArray(conditions.evidenceIds) || conditions.evidenceIds.length !== 4 || conditions.evidenceIds.some(id => typeof id !== "string" || !id) || new Set(conditions.evidenceIds).size !== 4 || !Array.isArray(conditions.evidenceHashes) || conditions.evidenceHashes.length !== 4 || !conditions.evidenceHashes.every(h => typeof h === "string" && /^[a-f0-9]{64}$/.test(h)) || !exactDocumentMatch(conditions.release, d)) return null;
  const attribution = parseDocumentAttribution(conditions.attribution);
  if (!attribution || a.createdByUserId !== attribution.recordingUserId ||
      attribution.recordingUserId === attribution.holderUserId || attribution.recordingUserId === attribution.approvingUserId ||
      attribution.evidenceOrigins[2] !== a.createdByUserId || attribution.evidenceOrigins[3] !== a.createdByUserId ||
      !exactDocumentMatch(attribution.evidenceOrigins, attribution.evidenceRecorders) ||
      !(await matchesDocumentHolder(client, instrument.id, a.holderPartyId, attribution.holderUserId))) return null;
  const approval = await resolveFrenchWardActionAuthorityWithClient({ client, userId: attribution.approvingUserId, action: FRENCH_WARD_ACTION.APPROVE_PROFILE_DOCUMENT_DISCLOSURE });
  if (!approval.allowed) return null;
  const evidence = await client.instrumentEvidence.findMany({ where: { instrumentId: instrument.id, id: { in: conditions.evidenceIds as string[] } } });
  if (evidence.length !== 4) return null;
  for (const [i] of releaseEvidence(d).entries()) {
    const row = evidence.find((e: { id: string }) => e.id === (conditions.evidenceIds as string[])[i]);
    const origin = attribution.evidenceOrigins[i];
    if (!row || row.contentHash !== (conditions.evidenceHashes as string[])[i] ||
        !matchesRecordedDecision(row, instrument.id, releaseEvidence(d)[i].kind, origin, originatingDecisionMetadata(d, i, origin, a.holderPartyId), now) ||
        row.recordedAt > a.effectiveAt || row.recordedAt.getTime() < Date.parse(releaseEvidence(d)[i].effectiveAt) ||
        (i === 1 && row.recordedAt < approval.standing.recognizedAt)) return null;
  }
  return { authorityId: a.id, release: d };
}
export async function currentAuthorizedProfileDocument(client: DocumentAuthorityClient) {
  const d = currentProfileDocumentRelease();
  return d ? resolveProfileDocumentAuthorityWithClient(client, d) : null;
}
