import "server-only";
import type { PrismaClient } from "@prisma/client";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { recordInstrumentAuthorityWithClient } from "@/domains/instruments/commands/recordInstrumentAuthorityWithClient";
import { revokeInstrumentAuthorityWithClient } from "@/domains/instruments/commands/revokeInstrumentAuthorityWithClient";
import { FRENCH_WARD_ACTION, resolveFrenchWardActionAuthorityWithClient } from "./governance/resolveFrenchWardActionAuthorityWithClient";
import { currentProfileDocumentRelease, PROFILE_DOCUMENT, parseProfileDocumentRelease } from "./profileSupportingDocument";
import {
  DOCUMENT_ACTION, DOCUMENT_AUTHORITY_KEY, WITHDRAWAL_SLOTS, documentEvidenceId,
  documentFingerprint, hasDocumentWithdrawal, lockProfileDocument, matchesDocumentHolder,
  matchesRecordedDecision, originatingDecisionMetadata, releaseEvidence,
  resolveProfileDocumentAuthorityWithClient, type DocumentAuthorityClient,
} from "./profileDocumentAuthorityWithClient";

type Tx = DocumentAuthorityClient & Pick<PrismaClient, "$queryRaw" | "domainEvent">;
type DecisionMetadata = ReturnType<typeof originatingDecisionMetadata> | {
  kind: string; decisionHash: string; holderPartyId: string; originUserId: string;
};
type DecisionRow = NonNullable<Parameters<typeof matchesRecordedDecision>[0]>;
const OPERATIONS = ["CONSENT", "APPROVE", "RECORD_RELEASE", "WITHDRAW_HOLDER", "WITHDRAW_INSTITUTIONAL"] as const;
type Command = { operation: (typeof OPERATIONS)[number]; decisionHash: string; holderPartyId: string };

export class ProfileDocumentGovernanceDenied extends Error {}

function deny(): never {
  throw new ProfileDocumentGovernanceDenied("PROFILE_DOCUMENT_GOVERNANCE_DENIED");
}

export function parseProfileDocumentCommand(value: unknown): Command | null {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 3) return null;
  const { operation, decisionHash, holderPartyId } = value as Partial<Command>;
  if (!operation || !OPERATIONS.includes(operation) || typeof decisionHash !== "string" ||
      !/^[a-f0-9]{64}$/.test(decisionHash) || typeof holderPartyId !== "string" ||
      !/^[A-Za-z0-9_-]{1,191}$/.test(holderPartyId)) return null;
  return { operation, decisionHash, holderPartyId };
}

async function lockOperatorEntitlement(tx: Tx, userId: string, now: Date) {
  const grants = await tx.$queryRaw<{ id: string }[]>`
    SELECT ur."id"
    FROM "UserRole" ur
    JOIN "RolePermission" rp ON rp."roleId" = ur."roleId"
    JOIN "Permission" p ON p."id" = rp."permissionId"
    WHERE ur."userId" = ${userId} AND ur."isActive" = true AND ur."revokedAt" IS NULL
      AND ur."grantedAt" <= ${now} AND rp."createdAt" <= ${now}
      AND p."key" = ${PERMISSIONS.FW_PROFILE_DOCUMENT_RECORD}
    ORDER BY ur."id"
    LIMIT 1
    FOR SHARE OF ur, rp, p
  `;
  if (!grants[0]) return deny();
  return grants[0].id;
}

async function persistDecision(tx: Tx, instrumentId: string, slot: string, userId: string, metadata: DecisionMetadata, now: Date) {
  const id = documentEvidenceId(instrumentId, slot);
  const previous = await tx.instrumentEvidence.findUnique({ where: { id } });
  if (previous) {
    if (!matchesRecordedDecision(previous, instrumentId, slot, userId, metadata, now)) return deny();
    return { row: previous, changed: false };
  }
  const row = await tx.instrumentEvidence.create({ data: {
    id, instrumentId, subjectId: instrumentId, subjectType: "INSTRUMENT", evidenceType: "DOCUMENT",
    title: slot, recordedByUserId: userId, recordedAt: now, contentHash: documentFingerprint(metadata), metadata,
  } });
  return { row, changed: true };
}

export async function governProfileDocumentRelease(client: Pick<PrismaClient, "$transaction">, input: Command) {
  const command = parseProfileDocumentCommand(input);
  const principal = await getPrincipal();
  if (!command || !principal?.userId) return deny();
  const userId = principal.userId;
  const { operation, holderPartyId, decisionHash } = command;
  const isWithdrawal = operation === "WITHDRAW_HOLDER" || operation === "WITHDRAW_INSTITUTIONAL";

  return client.$transaction(async (tx: Tx) => {
    await lockProfileDocument(tx);
    const now = new Date();
    const instrument = await tx.institutionalInstrument.findUnique({ where: { reference: PROFILE_DOCUMENT.reference } });
    if (!instrument || instrument.kind !== "GENERAL" || instrument.currentVersion !== PROFILE_DOCUMENT.version ||
        (!isWithdrawal && instrument.status !== "ACTIVE")) return deny();

    const { id: instrumentId } = instrument;
    const rows = await tx.instrumentAuthority.findMany({
      where: { instrumentId, authorityKey: DOCUMENT_AUTHORITY_KEY }, take: 2,
    });
    if (rows.length > 1) return deny();
    const prior = rows[0];
    const stored = prior?.conditions as { release?: unknown } | null | undefined;
    if (prior && (prior.holderPartyId !== holderPartyId || prior.action !== DOCUMENT_ACTION || prior.authorityClass !== "RESERVED")) return deny();
    const document = isWithdrawal && prior
      ? parseProfileDocumentRelease(JSON.stringify(stored?.release), prior.effectiveAt.getTime())
      : currentProfileDocumentRelease();
    const matchesProjection = !!document && documentFingerprint(document) === decisionHash;
    if ((!isWithdrawal || prior) && !matchesProjection) return deny();
    if (prior && documentFingerprint(stored?.release) !== decisionHash) return deny();

    const party = await tx.instrumentParty.findUnique({ where: { id: holderPartyId } });
    if (!party?.userId || !(await matchesDocumentHolder(tx, instrumentId, holderPartyId, party.userId))) return deny();
    const holderUserId = party.userId;
    const canActInstitutionally = async (actor: string, withdrawal = false) =>
      (await resolveFrenchWardActionAuthorityWithClient({
        client: tx, userId: actor,
        action: withdrawal ? FRENCH_WARD_ACTION.WITHDRAW_PROFILE_DOCUMENT_DISCLOSURE : FRENCH_WARD_ACTION.APPROVE_PROFILE_DOCUMENT_DISCLOSURE,
      })).allowed;

    if (isWithdrawal) {
      const holderWithdraws = operation === "WITHDRAW_HOLDER";
      if (holderWithdraws ? userId !== holderUserId : !(await canActInstitutionally(userId, true))) return deny();
      if (!matchesProjection) {
        // An accepted originating decision can still be withdrawn if the
        // configuration was removed, changed, or has expired before release.
        const slots = ["HOLDER_AUTHORIZATION", "INSTITUTIONAL_APPROVAL"];
        const decisions = await tx.instrumentEvidence.findMany({
          where: { instrumentId, id: { in: slots.map(slot => documentEvidenceId(instrumentId, slot)) } },
        });
        const matched = decisions.some((row: DecisionRow) => {
          const metadata = row.metadata as { kind?: string; decisionHash?: string; holderPartyId?: string; originUserId?: string } | null;
          return !!metadata?.kind && slots.includes(metadata.kind) && metadata.holderPartyId === holderPartyId &&
            metadata.decisionHash === decisionHash && metadata.originUserId === row.recordedByUserId &&
            matchesRecordedDecision(row, instrumentId, metadata.kind, row.recordedByUserId, metadata, now);
        });
        if (!matched) return deny();
      }
      const slot = WITHDRAWAL_SLOTS[holderWithdraws ? 0 : 1];
      const { changed, row } = await persistDecision(tx, instrumentId, slot, userId, {
        kind: slot, decisionHash, holderPartyId, originUserId: userId,
      }, now);
      if (!changed) return { changed: false };
      if (prior && !prior.revokedAt) {
        const result = await revokeInstrumentAuthorityWithClient({
          client: tx, authorityId: prior.id, revokedByUserId: userId, revokedAt: now,
        });
        if (!result.revoked) return deny();
      }
      await tx.domainEvent.create({ data: {
        streamType: "INSTITUTIONAL_INSTRUMENT", streamId: instrumentId,
        eventType: "FW_PROFILE_DOCUMENT_DISCLOSURE_WITHDRAWN", eventVersion: 1,
        payload: { authorityId: prior?.id ?? null, evidenceId: row.id, originUserId: userId, decisionHash },
        occurredAt: now,
      } });
      return { changed: true };
    }

    if (!document || prior?.revokedAt || await hasDocumentWithdrawal(tx, instrumentId)) return deny();
    if (operation === "CONSENT" || operation === "APPROVE") {
      const index = operation === "CONSENT" ? 0 : 1;
      if (index === 0 ? userId !== holderUserId : userId === holderUserId || !(await canActInstitutionally(userId))) return deny();
      const result = await persistDecision(tx, instrumentId, releaseEvidence(document)[index].kind, userId,
        originatingDecisionMetadata(document, index, userId, holderPartyId), now);
      return { changed: result.changed };
    }

    const operatorEntitlementReference = await lockOperatorEntitlement(tx, userId, now);
    const slots = releaseEvidence(document).map(e => e.kind);
    const evidenceIds = slots.map(slot => documentEvidenceId(instrumentId, slot));
    const evidence = await tx.instrumentEvidence.findMany({ where: { instrumentId, id: { in: evidenceIds.slice(0, 2) } } });
    const consent = evidence.find((row: DecisionRow) => row.id === evidenceIds[0]);
    const approval = evidence.find((row: DecisionRow) => row.id === evidenceIds[1]);
    const approvingUserId = approval?.recordedByUserId;
    if (!consent || !approval || !approvingUserId || approvingUserId === holderUserId ||
        userId === approvingUserId || userId === holderUserId ||
        !matchesRecordedDecision(consent, instrumentId, slots[0], holderUserId, originatingDecisionMetadata(document, 0, holderUserId, holderPartyId), now) ||
        !matchesRecordedDecision(approval, instrumentId, slots[1], approvingUserId, originatingDecisionMetadata(document, 1, approvingUserId, holderPartyId), now) ||
        !(await canActInstitutionally(approvingUserId))) return deny();

    if (prior) {
      if (prior.createdByUserId !== userId || !(await resolveProfileDocumentAuthorityWithClient(tx, document, now))) return deny();
      return { changed: false };
    }

    const admission = await persistDecision(tx, instrumentId, slots[2], userId, originatingDecisionMetadata(document, 2, userId, holderPartyId), now);
    const release = await persistDecision(tx, instrumentId, slots[3], userId, originatingDecisionMetadata(document, 3, userId, holderPartyId), now);
    if (!admission.changed || !release.changed) return deny();
    const origins = [holderUserId, approvingUserId, userId, userId];
    const result = await recordInstrumentAuthorityWithClient({
      client: tx, instrumentReference: PROFILE_DOCUMENT.reference, authorityKey: DOCUMENT_AUTHORITY_KEY,
      title: "Profile supporting-document disclosure", authorityClass: "RESERVED", holderPartyId,
      action: DOCUMENT_ACTION, effectiveAt: now,
      expiresAt: new Date(Math.min(...releaseEvidence(document).map(e => Date.parse(e.expiresAt)))),
      conditions: { release: document, evidenceIds,
        evidenceHashes: [consent, approval, admission.row, release.row].map(row => row.contentHash),
        attribution: { holderUserId, approvingUserId, recordingUserId: userId, evidenceOrigins: origins,
          evidenceRecorders: origins, operatorEntitlementReference },
      },
      actorUserId: userId,
    });
    if (!result.created || (await resolveProfileDocumentAuthorityWithClient(tx, document, now))?.authorityId !== result.authority.id) return deny();
    await tx.domainEvent.create({ data: {
      streamType: "INSTITUTIONAL_INSTRUMENT", streamId: instrumentId,
      eventType: "FW_PROFILE_DOCUMENT_DISCLOSURE_RECORDED", eventVersion: 1,
      payload: { authorityId: result.authority.id, evidenceIds, holderUserId, approvingUserId, recordingUserId: userId, decisionHash, operatorEntitlementReference },
      occurredAt: now,
    } });
    return { changed: true };
  }, { isolationLevel: "ReadCommitted" });
}
