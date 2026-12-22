import assert from "node:assert/strict";

import {
  generateRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  establishRecipientConfirmation,
  type ConfirmationFinalityDependencies,
  type RedeemedRecipientSession,
} from "../../src/domains/auth/recipientEntrance/confirmationFinality";

const origin = "https://axpt.io";

const endpoint =
  origin + "/api/auth/entrance/confirm";

const credential =
  generateRecipientEntranceCredential();

const now = new Date();

const session: RedeemedRecipientSession = {
  sessionId: "synthetic-session",
  tokenId: "synthetic-token-id",
  userId: "synthetic-recipient",
  email: "recipient@example.test",
  destination:
    "/french-ward/profile/edition-04",
  expiresAt: new Date(
    now.getTime() + 60000,
  ),
};

function request(
  requestOrigin: string | null = origin,
  method = "POST",
) {
  const headers = new Headers({
    "content-type": "application/json",
  });

  if (requestOrigin !== null) {
    headers.set("origin", requestOrigin);
  }

  return new Request(endpoint, {
    method,
    headers,
    body: method === "POST"
      ? JSON.stringify({ credential })
      : undefined,
  });
}

async function main() {
  let redemptions = 0;
  let signatures = 0;
  let invalidations = 0;

  const dependencies:
    ConfirmationFinalityDependencies = {
      async redeem(value) {
        redemptions++;

        assert.equal(value, credential);

        return session;
      },

      async sign(value) {
        signatures++;

        assert.deepEqual(value, session);

        return "synthetic-signed-token";
      },

      async invalidate(value) {
        invalidations++;

        assert.deepEqual(value, session);

        return true;
      },

      now: () => now,
    };

  for (const invalid of [
    request(null),
    request("null"),
    request("https://untrusted.example.test"),
    request(origin, "GET"),
  ]) {
    assert.deepEqual(
      await establishRecipientConfirmation(
        invalid,
        dependencies,
      ),
      { status: "DENIED" },
    );
  }

  assert.equal(redemptions, 0);
  assert.equal(signatures, 0);

  console.log("PASS_ACTUAL_ORIGIN_HELPER_ENFORCEMENT");

  assert.deepEqual(
    await establishRecipientConfirmation(
      request(),
      {
        ...dependencies,
        redeem: async () => null,
      },
    ),
    { status: "DENIED" },
  );

  assert.equal(signatures, 0);

  console.log("PASS_REDEMPTION_DENIAL");

  assert.deepEqual(
    await establishRecipientConfirmation(
      request(),
      {
        ...dependencies,
        async redeem() {
          throw new Error(
            "SYNTHETIC_REDEMPTION_FAILURE",
          );
        },
      },
    ),
    { status: "DENIED" },
  );

  console.log("PASS_REDEMPTION_EXCEPTION_DENIAL");

  const established =
    await establishRecipientConfirmation(
      request(),
      dependencies,
    );

  assert.deepEqual(established, {
    status: "ESTABLISHED",
    token: "synthetic-signed-token",
    destination: session.destination,
    expiresAt: session.expiresAt,
  });

  assert.equal(signatures, 1);
  assert.equal(invalidations, 0);

  console.log("PASS_EXACT_SESSION_ESTABLISHMENT");

  for (const destination of [
    "/admin",
    "//untrusted.example.test",
    "https://untrusted.example.test",
    "/transaction-intake",
  ]) {
    const invalid = {
      ...session,
      destination,
    };

    assert.deepEqual(
      await establishRecipientConfirmation(
        request(),
        {
          ...dependencies,
          redeem: async () => invalid,
          async invalidate(value) {
            assert.deepEqual(value, invalid);
            return true;
          },
        },
      ),
      { status: "DENIED" },
    );
  }

  assert.equal(signatures, 1);

  console.log("PASS_NONCANONICAL_DESTINATION_CONTAINMENT");

  const expired = {
    ...session,
    expiresAt: now,
  };

  assert.deepEqual(
    await establishRecipientConfirmation(
      request(),
      {
        ...dependencies,
        redeem: async () => expired,
        async invalidate(value) {
          assert.deepEqual(value, expired);
          return true;
        },
      },
    ),
    { status: "DENIED" },
  );

  assert.equal(signatures, 1);

  console.log("PASS_EXPIRED_SESSION_CONTAINMENT");

  assert.deepEqual(
    await establishRecipientConfirmation(
      request(),
      {
        ...dependencies,
        async sign() {
          throw new Error(
            "SYNTHETIC_SIGNING_FAILURE",
          );
        },
      },
    ),
    { status: "DENIED" },
  );

  assert.equal(invalidations, 1);

  console.log("PASS_SIGNING_FAILURE_CONTAINMENT");

  assert.deepEqual(
    await establishRecipientConfirmation(
      request(),
      {
        ...dependencies,
        sign: async () => "",
      },
    ),
    { status: "DENIED" },
  );

  assert.equal(invalidations, 2);

  console.log("PASS_EMPTY_SIGNATURE_CONTAINMENT");

  let clockReads = 0;

  assert.deepEqual(
    await establishRecipientConfirmation(
      request(),
      {
        ...dependencies,
        now() {
          return clockReads++ === 0
            ? now
            : session.expiresAt;
        },
      },
    ),
    { status: "DENIED" },
  );

  assert.equal(invalidations, 3);

  console.log("PASS_EXPIRY_DURING_SIGNING_CONTAINMENT");

  for (const invalidate of [
    async () => false,

    async () => {
      throw new Error(
        "SYNTHETIC_CONTAINMENT_FAILURE",
      );
    },
  ]) {
    const result =
      await establishRecipientConfirmation(
        request(),
        {
          ...dependencies,
          sign: async () => "",
          invalidate,
        },
      );

    assert.deepEqual(result, {
      status: "CONTAINMENT_REQUIRED",
    });

    assert.ok(
      !JSON.stringify(result).includes(
        credential,
      ),
    );
  }

  console.log("PASS_UNCONFIRMED_CONTAINMENT_DISTINCTION");

  console.log(
    "PASS_FINALITY_REGRESSION_GROUPS_10_OF_10",
  );
}

main().catch(error => {
  console.error(
    "FINALITY_QUALIFICATION_FAILED",
    error?.code ?? error?.name ?? "UNKNOWN",
  );

  process.exitCode = 1;
});
