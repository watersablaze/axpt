import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

import {
  generateRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  signRecipientSession,
} from "../../src/domains/auth/recipientEntrance/sessionSigning";

import {
  integrateRecipientConfirmation,
  type ConfirmationIntegrationDependencies,
} from "../../src/domains/auth/recipientEntrance/confirmationIntegration";

import type {
  RedeemedRecipientSession,
} from "../../src/domains/auth/recipientEntrance/confirmationFinality";

const rootSecret = randomBytes(32);

const credential =
  generateRecipientEntranceCredential();

const session: RedeemedRecipientSession = {
  sessionId: "synthetic-session",
  tokenId: "synthetic-token",
  userId: "synthetic-recipient",
  email: "recipient@example.test",
  destination:
    "/french-ward/profile/edition-04",
  expiresAt: new Date(
    Date.now() + 60000,
  ),
};

function request(
  origin = "https://axpt.io",
) {
  return new Request(
    "https://axpt.io/api/auth/entrance/confirm",
    {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({ credential }),
    },
  );
}

async function main() {
  let invalidations = 0;
  let redemptions = 0;
  let signatures = 0;

  const dependencies:
    ConfirmationIntegrationDependencies = {
      async redeem(value) {
        redemptions++;

        assert.equal(value, credential);

        return session;
      },

      async sign(value) {
        signatures++;

        return signRecipientSession(
          rootSecret,
          {
            userId: value.userId,
            email: value.email,
            tokenId: value.tokenId,
            expiresAt: value.expiresAt,
          },
        );
      },

      async invalidate(value) {
        invalidations++;

        assert.deepEqual(value, session);

        return true;
      },

      now: () => new Date(),
    };

  const success =
    await integrateRecipientConfirmation(
      request(),
      dependencies,
    );

  assert.equal(
    success.disposition,
    "ESTABLISHED",
  );

  assert.equal(
    success.response.status,
    200,
  );

  const cookie =
    success.response.cookies.get(
      "axpt_recipient_session",
    );

  assert.ok(cookie);

  assert.match(
    cookie.value,
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
  );

  assert.equal(signatures, 1);
  assert.equal(invalidations, 0);

  console.log(
    "PASS_ACTUAL_SIGNING_RESPONSE_INTEGRATION",
  );

  assert.deepEqual(
    await success.response.json(),
    {
      ok: true,
      destination: session.destination,
    },
  );

  assert.equal(
    success.response.headers.has(
      "x-middleware-set-cookie",
    ),
    false,
  );

  console.log(
    "PASS_SIGNED_SESSION_TRANSPORT_ISOLATION",
  );

  const crossOrigin =
    await integrateRecipientConfirmation(
      request("https://untrusted.example.test"),
      dependencies,
    );

  assert.equal(
    crossOrigin.disposition,
    "DENIED",
  );

  assert.equal(redemptions, 1);
  assert.equal(signatures, 1);

  console.log(
    "PASS_ORIGIN_DENIAL_BEFORE_REDEMPTION",
  );

  const signingFailure =
    await integrateRecipientConfirmation(
      request(),
      {
        ...dependencies,
        async sign() {
          throw new Error(
            "SYNTHETIC_SIGNING_FAILURE",
          );
        },
      },
    );

  assert.equal(
    signingFailure.disposition,
    "DENIED",
  );

  assert.equal(invalidations, 1);

  assert.equal(
    signingFailure.response.headers.has(
      "set-cookie",
    ),
    false,
  );

  console.log(
    "PASS_SIGNING_FAILURE_EXACT_CONTAINMENT",
  );

  const responseFailure =
    await integrateRecipientConfirmation(
      request(),
      {
        ...dependencies,

        buildResponse() {
          throw new Error(
            "SYNTHETIC_RESPONSE_FAILURE",
          );
        },
      },
    );

  assert.equal(
    responseFailure.disposition,
    "DENIED",
  );

  assert.equal(invalidations, 2);

  assert.equal(
    responseFailure.response.headers.has(
      "set-cookie",
    ),
    false,
  );

  console.log(
    "PASS_RESPONSE_FAILURE_EXACT_CONTAINMENT",
  );

  for (const invalidate of [
    async () => false,

    async () => {
      throw new Error(
        "SYNTHETIC_CONTAINMENT_FAILURE",
      );
    },
  ]) {
    const unresolved =
      await integrateRecipientConfirmation(
        request(),
        {
          ...dependencies,
          invalidate,

          buildResponse() {
            throw new Error(
              "SYNTHETIC_RESPONSE_FAILURE",
            );
          },
        },
      );

    assert.equal(
      unresolved.disposition,
      "CONTAINMENT_REQUIRED",
    );

    assert.equal(
      unresolved.response.status,
      403,
    );

    assert.equal(
      unresolved.response.headers.has(
        "set-cookie",
      ),
      false,
    );

    assert.deepEqual(
      await unresolved.response.json(),
      await responseFailure.response
        .clone().json(),
    );
  }

  console.log(
    "PASS_UNCONFIRMED_CONTAINMENT_NEUTRALITY",
  );

  let unexpectedResponse = 0;

  const denied =
    await integrateRecipientConfirmation(
      request(),
      {
        ...dependencies,

        redeem: async () => null,

        buildResponse() {
          unexpectedResponse++;

          throw new Error(
            "UNEXPECTED_RESPONSE_CONSTRUCTION",
          );
        },
      },
    );

  assert.equal(
    denied.disposition,
    "DENIED",
  );

  assert.equal(unexpectedResponse, 0);

  console.log(
    "PASS_DENIAL_BYPASSES_SESSION_TRANSPORT",
  );

  assert.equal(invalidations, 2);

  console.log(
    "PASS_NO_UNRELATED_CONTAINMENT_INVOCATION",
  );

  console.log(
    "PASS_INTEGRATION_REGRESSION_GROUPS_8_OF_8",
  );
}

main().catch(error => {
  console.error(
    "INTEGRATION_QUALIFICATION_FAILED",
    error?.code ?? error?.name ?? "UNKNOWN",
  );

  process.exitCode = 1;
});
