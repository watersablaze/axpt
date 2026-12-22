import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

export const RECIPIENT_SESSION_AUDIENCE =
  "axpt:recipient-entrance:v1";

export const RECIPIENT_SESSION_ISSUER =
  "axpt:recipient-authentication";

export function deriveRecipientSessionKey(
  rootSecret: Uint8Array,
): Uint8Array {
  if (rootSecret.byteLength === 0) {
    throw new Error("MISSING_SESSION_SIGNING_SECRET");
  }

  return createHmac("sha256", rootSecret)
    .update(RECIPIENT_SESSION_AUDIENCE)
    .digest();
}

export async function signRecipientSession(
  rootSecret: Uint8Array,
  input: {
    userId: string;
    email: string;
    tokenId: string;
    expiresAt: Date;
  },
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = Math.floor(
    input.expiresAt.getTime() / 1000,
  );

  if (
    !input.userId ||
    !input.email ||
    !input.tokenId ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= now ||
    expiresAt > now + 7 * 24 * 60 * 60
  ) {
    throw new Error("INVALID_RECIPIENT_SESSION");
  }

  return new SignJWT({
    userId: input.userId,
    email: input.email,
    tokenId: input.tokenId,
    tier: "institutional-visitor",
    displayName: "Institutional Recipient",
    roles: [],
  })
    .setProtectedHeader({
      alg: "HS256",
      typ: "JWT",
    })
    .setIssuer(RECIPIENT_SESSION_ISSUER)
    .setAudience(RECIPIENT_SESSION_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(expiresAt)
    .sign(deriveRecipientSessionKey(rootSecret));
}

export async function verifyRecipientSessionEnvelope(
  token: string,
  rootSecret: Uint8Array,
): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(
      token,
      deriveRecipientSessionKey(rootSecret),
      {
        algorithms: ["HS256"],
        audience: RECIPIENT_SESSION_AUDIENCE,
        issuer: RECIPIENT_SESSION_ISSUER,
        requiredClaims: [
          "exp", "iat", "iss", "aud",
        ],
      },
    );

    return (
      typeof payload.userId === "string" &&
      payload.userId.length > 0 &&
      typeof payload.email === "string" &&
      payload.email.length > 0 &&
      typeof payload.tokenId === "string" &&
      payload.tokenId.length > 0 &&
      payload.tier === "institutional-visitor" &&
      Array.isArray(payload.roles) &&
      payload.roles.length === 0
    );
  } catch {
    return false;
  }
}
