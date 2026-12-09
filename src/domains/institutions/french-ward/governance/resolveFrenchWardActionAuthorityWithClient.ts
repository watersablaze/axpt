import { createHash } from "node:crypto";
import type {
  PrismaClient,
} from "@prisma/client";

import {
  loadCurrentFrenchWardGoverningStandingWithClient,
  type FrenchWardCurrentGoverningStanding,
} from "./loadCurrentFrenchWardGoverningStandingWithClient";

export const FRENCH_WARD_ACTION = {
  SEND_LOE: "SEND_LOE",
  REVIEW_LOE_NOMINATION: "REVIEW_LOE_NOMINATION",
  ISSUE_LOE_INVITATION: "ISSUE_LOE_INVITATION",
  REVOKE_LOE_INVITATION: "REVOKE_LOE_INVITATION",
  REVIEW_LOE_SUBMISSION: "REVIEW_LOE_SUBMISSION",

  SEND_LOI:
    "SEND_LOI",

  REGISTER_BUYER_TRANSACTION:
    "REGISTER_BUYER_TRANSACTION",

  ADOPT_EXTERNAL_TRANSACTION_INTAKE:
    "ADOPT_EXTERNAL_TRANSACTION_INTAKE",

  PROMOTE_INTAKE_TO_OPPORTUNITY:
    "PROMOTE_INTAKE_TO_OPPORTUNITY",

  APPROVE_PROFILE_DOCUMENT_DISCLOSURE:
    "APPROVE_PROFILE_DOCUMENT_DISCLOSURE",

  WITHDRAW_PROFILE_DOCUMENT_DISCLOSURE:
    "WITHDRAW_PROFILE_DOCUMENT_DISCLOSURE",
} as const;

export type FrenchWardAction =
  (typeof FRENCH_WARD_ACTION)[keyof typeof FRENCH_WARD_ACTION];

export const FRENCH_WARD_ACTION_AUTHORITY_REASON = {
  INVALID_ACTION:
    "INVALID_ACTION",

  NO_AUTHENTICATED_USER:
    "NO_AUTHENTICATED_USER",

  NO_GOVERNING_STANDING:
    "NO_GOVERNING_STANDING",

  GOVERNING_STANDING_INACTIVE:
    "GOVERNING_STANDING_INACTIVE",

  ACTION_RESTRICTED:
    "ACTION_RESTRICTED",
} as const;

export type FrenchWardActionAuthorityDecision =
  | Readonly<{
      allowed: true;
      action: FrenchWardAction;
      standing: FrenchWardCurrentGoverningStanding;
    }>
  | Readonly<{
      allowed: false;
      action: FrenchWardAction;
      reason:
        (typeof FRENCH_WARD_ACTION_AUTHORITY_REASON)[keyof typeof FRENCH_WARD_ACTION_AUTHORITY_REASON];
      standing: FrenchWardCurrentGoverningStanding | null;
    }>;

const FRENCH_WARD_PROMOTION_GOVERNING_REFERENCE =
  "FW-GOV-002" as const;

// Documentary authority is distinct from commercial promotion authority.
// The designated institutional principal is bound by stable governing reference,
// never by display name, title, email, or administrator status.
const FRENCH_WARD_DOCUMENT_GOVERNING_REFERENCE = "FW-GOV-002" as const;

/**
 * Resolves French-Ward institutional action authority for an already
 * authenticated AXPT User.
 *
 * Governing standing is necessary but is not itself blanket authority.
 *
 * This resolver deliberately does NOT:
 * - authenticate the caller;
 * - inspect or grant AXPT roles / permissions;
 * - infer authority from email, name or title;
 * - infer representative or instrument authority;
 * - mutate institutional standing;
 * - mutate transaction state.
 *
 * Current institutional policy:
 * - every active French-Ward governing officer may send an LOI;
 * - every active French-Ward governing officer may register a buyer /
 *   transaction introduction;
 * - External Intake adoption and Intake -> Opportunity promotion are
 *   reserved to FW-GOV-002 and resolved as distinct actions.
 * - Institutional documentary approval and withdrawal are separately reserved
 *   to the designated FW-GOV-002 principal. Holder withdrawal is independent
 *   and is not an exercise of institutional governing standing.
 *   This resolver alone does not establish documentary evidence or operator entitlement.
 */
export async function resolveFrenchWardActionAuthorityWithClient(
  params: {
    client: Pick<
      PrismaClient,
      "frenchWardGoverningOfficer"
    > & Partial<Pick<PrismaClient, "instrumentAuthority" | "instrumentEvidence">>;
    userId: string;
    action: FrenchWardAction;
  },
): Promise<FrenchWardActionAuthorityDecision> {
  const action =
    params.action;

  if (
    !Object.values(FRENCH_WARD_ACTION).includes(
      action as FrenchWardAction,
    )
  ) {
    return {
      allowed: false,
      action,
      reason:
        FRENCH_WARD_ACTION_AUTHORITY_REASON.INVALID_ACTION,
      standing: null,
    } as FrenchWardActionAuthorityDecision;
  }

  if (action === FRENCH_WARD_ACTION.REVIEW_LOE_SUBMISSION) {
    return { allowed: false, action,
      reason: FRENCH_WARD_ACTION_AUTHORITY_REASON.ACTION_RESTRICTED, standing: null };
  }

  const userId =
    params.userId.trim();

  if (!userId) {
    return {
      allowed: false,
      action: params.action,
      reason:
        FRENCH_WARD_ACTION_AUTHORITY_REASON.NO_AUTHENTICATED_USER,
      standing: null,
    };
  }

  const standing =
    await loadCurrentFrenchWardGoverningStandingWithClient({
      client:
        params.client,
      userId,
    });

  if (!standing) {
    return {
      allowed: false,
      action: params.action,
      reason:
        FRENCH_WARD_ACTION_AUTHORITY_REASON.NO_GOVERNING_STANDING,
      standing: null,
    };
  }

  if (!standing.active) {
    return {
      allowed: false,
      action: params.action,
      reason:
        FRENCH_WARD_ACTION_AUTHORITY_REASON.GOVERNING_STANDING_INACTIVE,
      standing,
    };
  }

  if (
    (action === FRENCH_WARD_ACTION.APPROVE_PROFILE_DOCUMENT_DISCLOSURE ||
      action === FRENCH_WARD_ACTION.WITHDRAW_PROFILE_DOCUMENT_DISCLOSURE) &&
    (standing.reference !== FRENCH_WARD_DOCUMENT_GOVERNING_REFERENCE ||
      standing.userId !== userId ||
      !Number.isFinite(standing.recognizedAt.getTime()) ||
      standing.recognizedAt.getTime() > Date.now())
  ) {
    return {
      allowed: false,
      action: params.action,
      reason: FRENCH_WARD_ACTION_AUTHORITY_REASON.ACTION_RESTRICTED,
      standing,
    };
  }

  if (
    (action === FRENCH_WARD_ACTION.PROMOTE_INTAKE_TO_OPPORTUNITY ||
      action === FRENCH_WARD_ACTION.ADOPT_EXTERNAL_TRANSACTION_INTAKE) &&
    standing.reference !==
      FRENCH_WARD_PROMOTION_GOVERNING_REFERENCE
  ) {
    return {
      allowed: false,
      action: params.action,
      reason:
        FRENCH_WARD_ACTION_AUTHORITY_REASON.ACTION_RESTRICTED,
      standing,
    };
  }

  if (action === FRENCH_WARD_ACTION.SEND_LOE ||
      action === FRENCH_WARD_ACTION.REVIEW_LOE_NOMINATION ||
      action === FRENCH_WARD_ACTION.ISSUE_LOE_INVITATION ||
      action === FRENCH_WARD_ACTION.REVOKE_LOE_INVITATION) {
    if (standing.reference !== "FW-GOV-002" || !await hasSendLoeAuthority(params.client, userId)) {
      return { allowed: false, action,
        reason: FRENCH_WARD_ACTION_AUTHORITY_REASON.ACTION_RESTRICTED, standing };
    }
  }

  return {
    allowed: true,
    action: params.action,
    standing,
  };
}


/** Appointments remain separate from independently pinned action evidence. */
async function hasSendLoeAuthority(
  client: Partial<Pick<PrismaClient, "instrumentAuthority" | "instrumentEvidence">>,
  userId: string,
): Promise<boolean> {
  const id = process.env.FW_LOE_SEND_AUTHORITY_ID ?? "";
  const digest = process.env.FW_LOE_SEND_DECISION_SHA256 ?? "";
  if (!id || id.trim() !== id || !/^[a-f0-9]{64}$/.test(digest) ||
      !client.instrumentAuthority || !client.instrumentEvidence) return false;

  const now = new Date();
  const authority = await client.instrumentAuthority.findFirst({
    where: {
      id, authorityKey: "SEND_LOE", action: "SEND_LOE",
      authorityClass: { in: ["RESERVED", "DELEGATED"] },
      effectiveAt: { lte: now }, revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      instrument: { is: { reference: "KG-FWI-PA-2026-001", kind: "COOPERATION_FRAMEWORK",
        status: { in: ["EXECUTED", "ACTIVE"] } } },
      holderParty: { is: { userId } },
    },
    select: { id: true, instrumentId: true, holderPartyId: true, authorityClass: true,
      effectiveAt: true, expiresAt: true,
      holderParty: { select: { instrumentId: true } } },
  });
  if (!authority || !authority.holderPartyId ||
      authority.holderParty?.instrumentId !== authority.instrumentId) return false;

  const evidence = await client.instrumentEvidence.findMany({
    where: { instrumentId: authority.instrumentId, subjectType: "AUTHORITY",
      subjectId: authority.id, contentHash: digest, recordedAt: { lte: now } },
    select: { id: true }, take: 2,
  });
  if (evidence.length !== 1) return false;
  const decision = JSON.stringify([
    "FW_LOE_SEND_DECISION_V1", authority.instrumentId, authority.id, evidence[0].id,
    "FW-GOV-002", userId, authority.holderPartyId, authority.authorityClass,
    "SEND_LOE", "french-ward:loe-intake:v1", 1,
    authority.effectiveAt.toISOString(), authority.expiresAt?.toISOString() ?? null,
  ]);
  return createHash("sha256").update(decision, "utf8").digest("hex") === digest;
}
