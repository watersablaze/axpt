import { createHash } from "node:crypto";

type Evidence = { contentHash: string | null; metadata: unknown };
type Grant = {
  delegatedAuthorityId: string;
  instrumentId: string;
  authorityKey: string;
  holderPartyId: string;
  issuerUserId: string;
  acceptorUserId: string;
  evidenceId: string;
  issuerAuthorityId: string;
  acceptorAuthorityId: string;
  recipientUserId: string;
  issuedAt: string;
  acceptedAt: string;
  effectiveAt: string;
  expiresAt: string | null;
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function id(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value;
}
function timestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}
function isGrant(value: unknown): value is Grant {
  return record(value) && id(value.delegatedAuthorityId) && id(value.instrumentId) &&
    id(value.authorityKey) && id(value.holderPartyId) && id(value.issuerUserId) &&
    id(value.acceptorUserId) && id(value.evidenceId) && id(value.issuerAuthorityId) &&
    id(value.acceptorAuthorityId) && id(value.recipientUserId) && timestamp(value.issuedAt) &&
    timestamp(value.acceptedAt) && timestamp(value.effectiveAt) &&
    (value.expiresAt === null || timestamp(value.expiresAt));
}

/** The pin comes from independently verified documentary custody, never request input. */
export function readFoundationalDelegationDecision(evidence: Evidence, authorityId: string) {
  const pin = process.env.KOMAAS_FOUNDATIONAL_DECISION_SHA256;
  if (!pin || !/^[a-f0-9]{64}$/.test(pin) || evidence.contentHash !== pin ||
      !record(evidence.metadata)) return null;
  const document = evidence.metadata.foundationalDelegationDecision;
  if (typeof document !== "string" || document.length > 16000 ||
      createHash("sha256").update(document, "utf8").digest("hex") !== pin) return null;
  let decision: unknown;
  try { decision = JSON.parse(document); } catch { return null; }
  if (!record(decision) || decision.instrumentReference !== "KG-FWI-PA-2026-001" ||
      decision.version !== 1 || !id(decision.registrarUserId) ||
      !Array.isArray(decision.grants) || decision.grants.length !== 3 ||
      !decision.grants.every(isGrant)) return null;
  const grants: Grant[] = decision.grants;
  if (new Set(grants.map(grant => grant.delegatedAuthorityId)).size !== 3) return null;
  const grant = grants.find(item => item.delegatedAuthorityId === authorityId);
  return grant ? { registrarUserId: decision.registrarUserId, grant } : null;
}
