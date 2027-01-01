import {
  RECIPIENT_ENTRANCE_POLICY,
} from "./credential";

import {
  resolveRecipientEntranceDestination,
} from "./destination";

export function permitsConventionalSession(
  authenticationMethod: unknown,
): boolean {
  return (
    authenticationMethod === "LEGACY" ||
    authenticationMethod === "INSTITUTIONAL_PIN"
  );
}

export type RecipientSessionEvidence = {
  id: string;
  userId: string;
  authenticationMethod: string;
  status: string;
  expiresAt: Date;
  endedAt: Date | null;
  invalidatedAt: Date | null;
  recipientEntranceChallenge: {
    policy: string;
    userId: string;
    recipientEmail: string;
    destination: string;
    consumedAt: Date | null;
    revokedAt: Date | null;
    sessionId: string | null;
  } | null;
};

export function resolveRecipientSessionBinding(
  session: RecipientSessionEvidence,
  input: {
    userId: string;
    email: string;
    destination: unknown;
    now: Date;
  },
) {
  const destination =
    resolveRecipientEntranceDestination(
      input.destination,
    );

  const challenge =
    session.recipientEntranceChallenge;

  if (
    !destination ||
    !Number.isFinite(input.now.getTime()) ||
    !Number.isFinite(session.expiresAt.getTime()) ||
    session.authenticationMethod !== "RECIPIENT_EMAIL_LINK" ||
    session.status !== "active" ||
    session.endedAt !== null ||
    session.invalidatedAt !== null ||
    session.expiresAt <= input.now ||
    session.userId !== input.userId ||
    !challenge ||
    challenge.policy !== RECIPIENT_ENTRANCE_POLICY ||
    challenge.userId !== session.userId ||
    challenge.sessionId !== session.id ||
    challenge.recipientEmail !== input.email ||
    challenge.destination !== destination ||
    challenge.consumedAt === null ||
    !Number.isFinite(challenge.consumedAt.getTime()) ||
    challenge.consumedAt > input.now ||
    challenge.revokedAt !== null
  ) {
    return null;
  }

  /*
   * Authentication binding only.
   * The caller must independently revalidate
   * current institutional resource authorization.
   */
  return {
    sessionId: session.id,
    userId: session.userId,
    email: challenge.recipientEmail,
    destination,
  };
}
