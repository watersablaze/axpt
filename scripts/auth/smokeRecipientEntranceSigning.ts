import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

import {
  deriveRecipientSessionKey,
  signRecipientSession,
  verifyRecipientSessionEnvelope,
  RECIPIENT_SESSION_AUDIENCE,
  RECIPIENT_SESSION_ISSUER,
} from "../../src/domains/auth/recipientEntrance/sessionSigning";

async function main() {
  const root = randomBytes(32);
  const key = deriveRecipientSessionKey(root);

  assert.notDeepEqual(
    Buffer.from(key),
    root,
  );

  assert.deepEqual(
    deriveRecipientSessionKey(root),
    key,
  );

  console.log("PASS_SIGNING_KEY_DOMAIN_SEPARATION");

  const token = await signRecipientSession(root, {
    userId: "synthetic-recipient",
    email: "recipient@example.test",
    tokenId: "synthetic-token",
    expiresAt: new Date(Date.now() + 60_000),
  });

  assert.equal(
    await verifyRecipientSessionEnvelope(token, root),
    true,
  );

  console.log("PASS_RECIPIENT_ENVELOPE_VERIFICATION");

  await assert.rejects(
    jwtVerify(token, root, {
      algorithms: ["HS256"],
    }),
  );

  console.log("PASS_CONVENTIONAL_SIGNATURE_DENIAL");

  const claims = {
    userId: "synthetic-recipient",
    email: "recipient@example.test",
    tokenId: "synthetic-token",
    tier: "institutional-visitor",
    roles: [],
  };

  async function synthetic(
    patch: Record<string, unknown>,
    audience = RECIPIENT_SESSION_AUDIENCE,
    issuer = RECIPIENT_SESSION_ISSUER,
    signingKey: Uint8Array = key,
    expiration = "1m",
  ) {
    return new SignJWT({ ...claims, ...patch })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience(audience)
      .setIssuer(issuer)
      .setIssuedAt()
      .setExpirationTime(expiration)
      .sign(signingKey);
  }

  const conventional = await synthetic(
    {},
    RECIPIENT_SESSION_AUDIENCE,
    RECIPIENT_SESSION_ISSUER,
    root,
  );

  assert.equal(
    await verifyRecipientSessionEnvelope(
      conventional, root,
    ),
    false,
  );

  console.log("PASS_CONVENTIONAL_TOKEN_RECIPIENT_DENIAL");

  assert.equal(
    await verifyRecipientSessionEnvelope(
      await synthetic({}, "other-audience"),
      root,
    ),
    false,
  );

  assert.equal(
    await verifyRecipientSessionEnvelope(
      await synthetic(
        {},
        RECIPIENT_SESSION_AUDIENCE,
        "other-issuer",
      ),
      root,
    ),
    false,
  );

  console.log("PASS_AUDIENCE_AND_ISSUER_DENIAL");

  for (const patch of [
    { roles: ["ADMIN"] },
    { tier: "operations" },
    { userId: "" },
    { email: "" },
    { tokenId: "" },
  ]) {
    assert.equal(
      await verifyRecipientSessionEnvelope(
        await synthetic(patch),
        root,
      ),
      false,
    );
  }

  console.log("PASS_ELEVATED_OR_INVALID_CLAIM_DENIAL");

  assert.equal(
    await verifyRecipientSessionEnvelope(
      await synthetic(
        {},
        RECIPIENT_SESSION_AUDIENCE,
        RECIPIENT_SESSION_ISSUER,
        key,
        "-1m",
      ),
      root,
    ),
    false,
  );

  console.log("PASS_EXPIRED_ENVELOPE_DENIAL");

  assert.equal(
    await verifyRecipientSessionEnvelope(
      token,
      randomBytes(32),
    ),
    false,
  );

  console.log("PASS_UNRELATED_SIGNING_KEY_DENIAL");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
