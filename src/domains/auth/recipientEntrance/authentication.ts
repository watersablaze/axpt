import {
  generateRecipientEntranceCredential,
  hashRecipientEntranceCredential,
  isRecipientEntranceCredential,
  isRecipientEntranceChallengeCurrent,
  recipientEntranceExpiry,
  RECIPIENT_ENTRANCE_POLICY,
} from "./credential";

import {
  resolveRecipientEntranceDestination,
} from "./destination";

export type RecipientIdentity = {
  userId: string;
  email: string;
};

export type RecipientEntranceChallenge = {
  id: string;
  credentialHash: string;
  policy: string;
  userId: string;
  recipientEmail: string;
  destination: string;
  expiresAt: Date;
  consumedAt: Date | null;
  revokedAt: Date | null;
  sessionId: string | null;
};

export type RecipientEntranceIssueDependencies = {
  /*
   * Resolve existing identity and destination eligibility.
   * Never create a user, grant, appointment or standing.
   */
  resolveEligibleRecipient(input: {
    email: string;
    destination: string;
    now: Date;
  }): Promise<RecipientIdentity | null>;

  /*
   * Durable atomic issuance claim.
   * Enforce request throttling and concurrent issuance policy.
   * Revalidate identity and eligibility before persistence.
   */
  claimChallenge(input: {
    credentialHash: string;
    policy: string;
    userId: string;
    recipientEmail: string;
    destination: string;
    issuedAt: Date;
    expiresAt: Date;
  }): Promise<boolean>;
};

export type RecipientEntranceRedemptionDependencies = {
  findChallenge(
    credentialHash: string,
  ): Promise<RecipientEntranceChallenge | null>;

  /*
   * Mandatory transactional authority boundary.
   *
   * Lock and reload identity and challenge.
   * Revalidate current destination authorization.
   * Reject privileged or otherwise ineligible audiences.
   * Consume the exact challenge using a conditional update.
   * Create a restricted persisted session.
   * Bind the challenge to that session.
   *
   * All operations commit together or roll back together.
   */
  redeemAtomically(input: {
    challengeId: string;
    credentialHash: string;
    expectedUserId: string;
    expectedEmail: string;
    expectedDestination: string;
    now: Date;
  }): Promise<{
    sessionId: string;
    tokenId: string;
    userId: string;
    email: string;
    destination: string;
    expiresAt: Date;
  } | null>;
};

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;

  const email = raw.trim().toLowerCase();

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return null;
  }

  return email;
}

export async function issueRecipientEntrance(
  dependencies: RecipientEntranceIssueDependencies,
  input: {
    email: unknown;
    destination: unknown;
    now: Date;
  },
) {
  const email = normalizeEmail(input.email);

  const destination =
    resolveRecipientEntranceDestination(
      input.destination,
    );

  if (
    !email ||
    !destination ||
    !Number.isFinite(input.now.getTime())
  ) {
    return null;
  }

  const identity =
    await dependencies.resolveEligibleRecipient({
      email,
      destination,
      now: input.now,
    });

  if (
    !identity?.userId ||
    normalizeEmail(identity.email) !== email
  ) {
    return null;
  }

  const credential =
    generateRecipientEntranceCredential();

  const expiresAt =
    recipientEntranceExpiry(input.now);

  const claimed =
    await dependencies.claimChallenge({
      credentialHash:
        hashRecipientEntranceCredential(credential),
      policy: RECIPIENT_ENTRANCE_POLICY,
      userId: identity.userId,
      recipientEmail: email,
      destination,
      issuedAt: input.now,
      expiresAt,
    });

  if (!claimed) return null;

  /*
   * Raw credential is for immediate server-side
   * correspondence only. Never return it to the requester,
   * persist it, or include it in an audit event.
   */
  return {
    credential,
    recipientEmail: email,
    expiresAt,
  };
}

export async function redeemRecipientEntrance(
  dependencies: RecipientEntranceRedemptionDependencies,
  input: {
    credential: unknown;
    now: Date;
  },
) {
  if (
    !isRecipientEntranceCredential(input.credential) ||
    !Number.isFinite(input.now.getTime())
  ) {
    return null;
  }

  const credentialHash =
    hashRecipientEntranceCredential(input.credential);

  const challenge =
    await dependencies.findChallenge(credentialHash);

  if (
    !challenge ||
    challenge.credentialHash !== credentialHash ||
    challenge.policy !== RECIPIENT_ENTRANCE_POLICY ||
    challenge.sessionId !== null ||
    !isRecipientEntranceChallengeCurrent(
      challenge,
      input.now,
    ) ||
    resolveRecipientEntranceDestination(
      challenge.destination,
    ) !== challenge.destination ||
    normalizeEmail(challenge.recipientEmail) !==
      challenge.recipientEmail
  ) {
    return null;
  }

  return dependencies.redeemAtomically({
    challengeId: challenge.id,
    credentialHash,
    expectedUserId: challenge.userId,
    expectedEmail: challenge.recipientEmail,
    expectedDestination: challenge.destination,
    now: input.now,
  });
}
