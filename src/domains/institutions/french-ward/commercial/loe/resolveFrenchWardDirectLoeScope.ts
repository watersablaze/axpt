import { createHash } from "node:crypto";
import type { Prisma } from "@axpt/source-authority-join";

export const FW_DIRECT_LOE_ACTION = "ORIGINATE_LOE";
export const FW_DIRECT_LOE_REFERENCE_PREFIX = "LOE-DIRECT-";
const resource = "french-ward:loe-intake:v1";
const governingReference = "FW-GOV-002";

type Client = Pick<Prisma.TransactionClient, "frenchWardGoverningOfficer" | "instrumentAuthority" |
  "institutionalCoordinationBinding" | "instrumentEvidence">;

export async function resolveFrenchWardDirectLoeScope(client: Client, userId: string, now: Date) {
  const reference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE;
  const id = process.env.FW_LOE_ORIGINATE_AUTHORITY_ID;
  const digest = process.env.FW_LOE_ORIGINATE_DECISION_SHA256;
  if (!reference || !id || !digest || !/^[a-f0-9]{64}$/.test(digest) ||
      id === process.env.FW_LOE_SEND_AUTHORITY_ID) return null;

  const officer = await client.frenchWardGoverningOfficer.findFirst({
    where: { userId, reference: governingReference, status: "ACTIVE", endedAt: null, recognizedAt: { lte: now } },
    select: { id: true },
  });
  if (!officer) return null;
  const binding = await client.institutionalCoordinationBinding.findFirst({
    where: { reference, state: "ACTIVE", revokedAt: null, effectiveAt: { lte: now },
      authority: { is: { authorityClass: { not: "PROHIBITED" }, revokedAt: null,
        effectiveAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } },
      instrument: { is: { reference: "KG-FWI-PA-2026-001", kind: "COOPERATION_FRAMEWORK",
        status: { in: ["EXECUTED", "ACTIVE"] } } } },
    select: { id: true, instrumentId: true },
  });
  if (!binding) return null;

  const authority = await client.instrumentAuthority.findFirst({
    where: { id, instrumentId: binding.instrumentId, authorityKey: FW_DIRECT_LOE_ACTION, action: FW_DIRECT_LOE_ACTION,
      authorityClass: "RESERVED", effectiveAt: { lte: now }, revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      holderParty: { is: { instrumentId: binding.instrumentId, userId, role: "DELIBERATOR" } } },
    select: { holderPartyId: true, effectiveAt: true, expiresAt: true },
  });
  if (!authority?.holderPartyId) return null;
  const evidence = await client.instrumentEvidence.findMany({
    where: { instrumentId: binding.instrumentId, subjectId: id, subjectType: "AUTHORITY",
      contentHash: digest, recordedAt: { lte: now } },
    select: { id: true }, take: 2,
  });
  if (evidence.length !== 1) return null;
  const decision = JSON.stringify([
    "FW_LOE_ORIGINATE_DECISION_V1", binding.instrumentId, id, evidence[0].id, governingReference,
    userId, authority.holderPartyId, "RESERVED", FW_DIRECT_LOE_ACTION, resource, 1, binding.id,
    authority.effectiveAt.toISOString(), authority.expiresAt?.toISOString() ?? null,
  ]);
  if (createHash("sha256").update(decision, "utf8").digest("hex") !== digest) return null;
  return { ...binding, nominationAuthorityId: id, officerId: officer.id,
    evidenceId: evidence[0].id, holderPartyId: authority.holderPartyId };
}

export function directLoeMemberScope(binding: { id: string; instrumentId: string }, now: Date): Prisma.InstitutionalCoordinationMemberWhereInput {
  return { bindingId: binding.id, instrumentId: binding.instrumentId, state: "ACTIVE",
    effectiveAt: { lte: now }, revokedAt: null,
    institutionParty: { is: { instrumentId: binding.instrumentId, role: "COMMERCIAL_PARTICIPANT", userId: null } },
    evidence: { is: { instrumentId: binding.instrumentId } } };
}

export function directLoeEventKey(nominationId: string) {
  return "LOE_FW_ORIGINATED:" + nominationId;
}
