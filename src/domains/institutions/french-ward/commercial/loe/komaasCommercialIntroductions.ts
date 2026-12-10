import "server-only";
import { randomUUID, createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { getSessionFromCookie } from "@/lib/auth/session";
import { prisma } from "@/infrastructure/db/prisma";
import type { Prisma } from "@axpt/source-authority-join";
import { recordInstrumentEvidenceWithClient } from "../../../../instruments/commands/recordInstrumentEvidenceWithClient";
import { canCoordinateRoyalIntroductions } from "../../../../instruments/access/komaasRoyalIntroductions";
import { KOMAAS_COMMERCIAL_INTRODUCTION_STREAM } from "./loeApplicationContract";
import { KOMAAS_FOUNDATIONAL } from "../../../../instruments/access/komaasFoundationalParticipation";
import { FRENCH_WARD_ACTION, resolveFrenchWardActionAuthorityWithClient } from "../../governance/resolveFrenchWardActionAuthorityWithClient";

import { resolveFrenchWardDirectLoeScope } from "./resolveFrenchWardDirectLoeScope";

const streamType = KOMAAS_COMMERCIAL_INTRODUCTION_STREAM;
const prepared = "KOMAAS_COMMERCIAL_INTRODUCTION_PREPARED";
const admitted = "KOMAAS_COMMERCIAL_INTRODUCTION_ADMITTED";
const instrumentReference = KOMAAS_FOUNDATIONAL.reference;
const sha = /^[a-f0-9]{64}$/;
const officialStanding = "FW-GOV-002";
const nameKey = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
/** A nomination/issuance authority is NOT a party/evidence-registration authority.
 * This operational permission is restricted to FW's recognized governing officer,
 * their own participant party in the executed partnership, and FW's principal party. */
async function canRegisterCoordination(client: Client, userId: string, instrumentId: string) {
  const officer = await client.frenchWardGoverningOfficer.findUnique({
    where: { userId }, select: { reference: true, status: true, endedAt: true, recognizedAt: true },
  });
  if (!officer || officer.reference !== officialStanding || officer.status !== "ACTIVE" ||
      officer.endedAt !== null || officer.recognizedAt > new Date()) return false;
  const ownParty = await client.instrumentParty.findFirst({ where: {
    instrumentId, userId, role: "DELIBERATOR",
  }, select: { id: true } });
  const frenchWard = await client.instrumentParty.findFirst({ where: {
    instrumentId, userId: null, role: "PRINCIPAL", displayName: "French-Ward, Inc.",
  }, select: { id: true } });
  return Boolean(ownParty && frenchWard);
}

type Client = Prisma.TransactionClient;

async function actor() {
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  const sessionId = session?.persistedSessionId;
  if (!session || !sessionId || !principal || principal.userId !== session.userId || principal.sessionId !== sessionId) notFound();
  return { userId: principal.userId, email: principal.email, sessionId };
}
type Actor = Awaited<ReturnType<typeof actor>>;

async function access(client: Client, user: Actor) {
  const now = new Date();
  const session = await client.session.findFirst({
    where: { id: user.sessionId, userId: user.userId, status: "active", startedAt: { lte: now },
      expiresAt: { gt: now }, endedAt: null, invalidatedAt: null },
    select: { id: true },
  });
  const reference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE;
  if (!session || !reference) return null;
  const binding = await client.institutionalCoordinationBinding.findFirst({
    where: {
      reference, representativeUserId: KOMAAS_FOUNDATIONAL.recipients.komana.id,
      state: "ACTIVE", effectiveAt: { lte: now }, revokedAt: null,
      instrument: { is: { reference: KOMAAS_FOUNDATIONAL.reference, kind: "COOPERATION_FRAMEWORK",
        status: { in: ["EXECUTED", "ACTIVE"] } } },
      authority: { is: { authorityClass: { not: "PROHIBITED" }, revokedAt: null,
        effectiveAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } },
    },
    select: { id: true, instrumentId: true },
  });
  if (!binding) return null;
  const prepare = await canCoordinateRoyalIntroductions(client, user.userId, user.email);
  const review = !prepare && (await resolveFrenchWardActionAuthorityWithClient({
    client, userId: user.userId, action: FRENCH_WARD_ACTION.REVIEW_LOE_NOMINATION,
  })).allowed;
  const register = review && await canRegisterCoordination(client, user.userId, binding.instrumentId);
  const direct = register ? await resolveFrenchWardDirectLoeScope(client, user.userId, now) : null;
  const directPrepare = direct?.id === binding.id;
  return prepare || review ? { binding, prepare, review, register, directPrepare } : null;
}

export async function loadCommercialIntroductions(required?: true): Promise<NonNullable<Awaited<ReturnType<typeof readCommercialIntroductions>>>>;
export async function loadCommercialIntroductions(required: false): ReturnType<typeof readCommercialIntroductions>;
export async function loadCommercialIntroductions(required = true) {
  const result = await readCommercialIntroductions();
  if (!result && required) notFound();
  return result;
}

async function readCommercialIntroductions() {
  const user = await actor();
  const standing = await access(prisma, user);
  if (!standing) return null;
  const rows = await prisma.domainEvent.findMany({
    where: { streamType, streamId: standing.binding.id, eventType: { in: [prepared, admitted] } },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: { id: true, eventType: true, payload: true },
  });
  type Row = typeof rows[number];
  const decisions = new Set(rows.flatMap((row: Row) => {
    const payload = row.payload;
    return row.eventType === admitted && payload && typeof payload === "object" &&
      !Array.isArray(payload) && typeof payload.preparationId === "string" ? [payload.preparationId] : [];
  }));
  const parties = standing.register ? await prisma.instrumentParty.findMany({
    where: { instrumentId: standing.binding.instrumentId, role: "COMMERCIAL_PARTICIPANT", userId: null },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    select: { id: true, displayName: true },
  }) : [];
  return { prepare: standing.prepare, directPrepare: standing.directPrepare, review: standing.review, register: Boolean(standing.register), parties,
    records: rows.flatMap((row: Row) => {
    const payload = row.payload;
    if (row.eventType !== prepared || !payload || typeof payload !== "object" || Array.isArray(payload) ||
        typeof payload.name !== "string" || typeof payload.jurisdiction !== "string" || typeof payload.context !== "string") return [];
    return [{ id: row.id, name: payload.name, jurisdiction: payload.jurisdiction, context: payload.context,
      representativeName: typeof payload.representativeName === "string" ? payload.representativeName : "",
      representativeCapacity: typeof payload.representativeCapacity === "string" ? payload.representativeCapacity : "",
      admitted: decisions.has(row.id) }];
  }) };
}

function field(data: FormData, key: string, limit: number) {
  const value = data.get(key);
  if (typeof value !== "string" || !value.trim() || value.length > limit ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw Error("INVALID_COMMERCIAL_INTRODUCTION");
  return value.trim();
}

async function execute<T>(work: (tx: Client, user: Actor, standing: NonNullable<Awaited<ReturnType<typeof access>>>) => Promise<T>) {
  const user = await actor();
  return prisma.$transaction(async (tx: Client) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "User" WHERE "id"=${user.userId} AND "email"=${user.email} FOR UPDATE`;
    if (locked.length !== 1) notFound();
    const standing = await access(tx, user);
    if (!standing) notFound();
    await tx.$queryRaw`SELECT "id" FROM "InstitutionalCoordinationBinding" WHERE "id"=${standing.binding.id} FOR UPDATE`;
    return work(tx, user, standing);
  }, { isolationLevel: "Serializable" });
}

export async function prepareCommercialIntroduction(data: FormData, direct = false) {
  const name = field(data, "name", 200);
  const jurisdiction = field(data, "jurisdiction", 120);
  const context = field(data, "context", 3000);
  const representativeName = optionalField(data, "representativeName", 160);
  const representativeCapacity = optionalField(data, "representativeCapacity", 160);
  return execute(async (tx, user, standing) => {
    if (direct ? !standing.directPrepare : !standing.prepare) notFound();
    const now = new Date();
    const record = await tx.domainEvent.create({ data: {
      id: randomUUID(), streamType, streamId: standing.binding.id, eventType: prepared, eventVersion: 1,
      payload: { name, jurisdiction, context, representativeName, representativeCapacity }, metadata: { actorUserId: user.userId },
      occurredAt: now, processedAt: now,
    }, select: { id: true } });
    return record.id;
  });
}

function optionalField(data: FormData, key: string, limit: number) {
  const value = data.get(key);
  if (value === null) return "";
  if (typeof value !== "string" || value.length > limit ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))
    throw Error("INVALID_COMMERCIAL_INTRODUCTION");
  return value.trim();
}

/** Captured text is hashed server-side. External documentary fingerprints must
 * be provided from actual source bytes; never infer them from a filename. */
function evidenceInput(data: FormData) {
  const evidenceType = field(data, "evidenceType", 24);
  if (!["DOCUMENT", "ATTESTATION", "EXTERNAL_RECORD"].includes(evidenceType))
    throw Error("COMMERCIAL_EVIDENCE_KIND_INVALID");
  const title = field(data, "evidenceTitle", 200);
  const originator = field(data, "evidenceOriginator", 200);
  const sourceDate = field(data, "evidenceDate", 40);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate) ||
      new Date(sourceDate + "T00:00:00.000Z").toISOString().slice(0, 10) !== sourceDate ||
      sourceDate > new Date().toISOString().slice(0, 10)) throw Error("COMMERCIAL_EVIDENCE_DATE_INVALID");
  const content = optionalField(data, "evidenceContent", 12000);
  const uri = optionalField(data, "evidenceUri", 2000);
  const suppliedHash = optionalField(data, "evidenceSha256", 64).toLowerCase();
  let contentHash: string;
  if (evidenceType === "ATTESTATION" || (evidenceType === "EXTERNAL_RECORD" && content)) {
    if (!content) throw Error("COMMERCIAL_ATTESTATION_TEXT_REQUIRED");
    // Hash the exact recorded UTF-8 statement/correspondence, not a filename.
    contentHash = createHash("sha256").update(content, "utf8").digest("hex");
    if (suppliedHash && suppliedHash !== contentHash) throw Error("COMMERCIAL_TEXT_FINGERPRINT_MISMATCH");
  } else {
    if (!uri || !sha.test(suppliedHash)) throw Error("COMMERCIAL_DOCUMENTARY_CUSTODY_REQUIRED");
    // The source bytes digest is supplied and attributed, not independently
    // verified by the application without access to the custody object.
    contentHash = suppliedHash;
  }
  return { evidenceType: evidenceType as "DOCUMENT" | "ATTESTATION" | "EXTERNAL_RECORD",
    title, originator, sourceDate, content, uri: uri || null, contentHash };
}

export async function admitCommercialIntroduction(data: FormData) {
  const preparationId = field(data, "preparationId", 150);
  const partySelection = field(data, "partySelection", 150);
  const useExisting = partySelection !== "CREATE_NEW";
  const evidence = evidenceInput(data);
  return execute(async (tx, user, standing) => {
    // This gate is independent of the SEND_LOE authority. It checks the exact
    // institutional principal and governing officer before any party/evidence write.
    if (!standing.review || !standing.register) throw Error("COMMERCIAL_REGISTRATION_AUTHORITY_REQUIRED");
    const { id: bindingId, instrumentId } = standing.binding;
    const draft = await tx.domainEvent.findFirst({
      where: { id: preparationId, streamType, streamId: bindingId, eventType: prepared },
      select: { payload: true, metadata: true, occurredAt: true },
    });
    if (!draft) throw Error("COMMERCIAL_PREPARATION_UNAVAILABLE");
    const payload = draft.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
        typeof payload.name !== "string" || !payload.name.trim() ||
        typeof payload.jurisdiction !== "string" || !payload.jurisdiction.trim() ||
        typeof payload.context !== "string" || !payload.context.trim())
      throw Error("COMMERCIAL_PREPARATION_INVALID");
    const decision = await tx.domainEvent.findFirst({
      where: { streamType, streamId: bindingId, eventType: admitted,
        payload: { path: ["preparationId"], equals: preparationId } }, select: { id: true },
    });
    if (decision) throw Error("COMMERCIAL_PREPARATION_ALREADY_ADMITTED");
    const matches = await tx.instrumentParty.findMany({ where: {
      instrumentId, role: "COMMERCIAL_PARTICIPANT", userId: null,
    }, select: { id: true, displayName: true } });
    const sameName = matches.filter(p => nameKey(p.displayName) === nameKey(payload.name as string));
    if (sameName.length > 1) throw Error("COMMERCIAL_INSTITUTION_AMBIGUOUS");
    let party;
    if (useExisting) {
      party = sameName.find(p => p.id === partySelection);
      if (!party) throw Error("COMMERCIAL_CANONICAL_PARTY_MISMATCH");
    } else {
      if (sameName.length) throw Error("COMMERCIAL_INSTITUTION_ALREADY_EXISTS_SELECT_IT");
      party = await tx.instrumentParty.create({
        data: { instrumentId, userId: null, displayName: payload.name.trim(),
          role: "COMMERCIAL_PARTICIPANT", authorityClass: null },
        select: { id: true, displayName: true },
      });
    }
    const previous = await tx.institutionalCoordinationMember.findFirst({
      where: { bindingId, institutionPartyId: party.id }, select: { id: true },
    });
    if (previous) throw Error("COMMERCIAL_INSTITUTION_ALREADY_ADMITTED");
    // Single SERIALIZABLE transaction: party + evidence + member + event roll
    // back together. Source custody is truthful; no file upload is implied.
    const recorded = await recordInstrumentEvidenceWithClient({
      client: tx, instrumentReference,
      evidenceType: evidence.evidenceType, subjectType: "RELATION", subjectId: party.id,
      title: evidence.title, uri: evidence.uri, contentHash: evidence.contentHash,
      metadata: { sourceOriginator: evidence.originator, sourceDate: evidence.sourceDate,
        sourceClassification: evidence.evidenceType, fullText: evidence.content || undefined,
        custody: evidence.uri ? "EXTERNALLY_CONTROLLED_SOURCE" : "RECORDED_TEXT_IN_INSTRUMENT_LEDGER",
        preparationId, preparationActorUserId: draft.metadata && typeof draft.metadata === "object" &&
          !Array.isArray(draft.metadata) ? draft.metadata.actorUserId : null,
        preparationOccurredAt: draft.occurredAt.toISOString(),
        institutionJurisdiction: payload.jurisdiction,
        introductionContext: payload.context,
        representativeName: typeof payload.representativeName === "string" ? payload.representativeName : null,
        representativeCapacity: typeof payload.representativeCapacity === "string" ? payload.representativeCapacity : null,
        hashSemantics: evidence.content ? "SHA256_UTF8_RECORDED_TEXT" : "REVIEWER_DECLARED_SHA256_SOURCE_BYTES" },
      recordedByUserId: user.userId,
    });
    const now = new Date();
    const member = await tx.institutionalCoordinationMember.create({
      data: { bindingId, instrumentId, institutionPartyId: party.id, evidenceId: recorded.evidence.id,
        admittedByUserId: user.userId, state: "ACTIVE", effectiveAt: now },
      select: { id: true },
    });
    await tx.domainEvent.create({ data: {
      streamType, streamId: bindingId, eventType: admitted, eventVersion: 1,
      payload: { preparationId, memberId: member.id, partyId: party.id, evidenceId: recorded.evidence.id },
      metadata: { actorUserId: user.userId }, occurredAt: now, processedAt: now,
    } });
    return { memberId: member.id, partyId: party.id, evidenceId: recorded.evidence.id };
  });
}
