import {
  createHash,
  randomBytes,
} from "node:crypto";

export const RECIPIENT_ENTRANCE_POLICY =
  "AXPT_RECIPIENT_ENTRANCE_V1" as const;

export const RECIPIENT_ENTRANCE_LIFETIME_MS =
  10 * 60 * 1000;

export function generateRecipientEntranceCredential() {
  return randomBytes(32).toString("base64url");
}

export function isRecipientEntranceCredential(
  value: unknown,
): value is string {
  return (
    typeof value === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(value) &&
    Buffer.from(value, "base64url")
      .toString("base64url") === value
  );
}

export function hashRecipientEntranceCredential(
  credential: string,
) {
  if (!isRecipientEntranceCredential(credential)) {
    throw new Error("INVALID_ENTRANCE_CREDENTIAL");
  }

  return createHash("sha256")
    .update(RECIPIENT_ENTRANCE_POLICY)
    .update("\0")
    .update(credential)
    .digest("hex");
}

export function recipientEntranceExpiry(now: Date) {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("INVALID_DECISION_TIME");
  }

  return new Date(
    now.getTime() + RECIPIENT_ENTRANCE_LIFETIME_MS,
  );
}

export function isRecipientEntranceChallengeCurrent(
  challenge: {
    expiresAt: Date;
    consumedAt: Date | null;
    revokedAt: Date | null;
  },
  now: Date,
) {
  return (
    Number.isFinite(now.getTime()) &&
    Number.isFinite(challenge.expiresAt.getTime()) &&
    challenge.consumedAt === null &&
    challenge.revokedAt === null &&
    challenge.expiresAt.getTime() > now.getTime()
  );
}
