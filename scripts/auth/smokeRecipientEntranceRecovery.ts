import assert from "node:assert/strict";

import {
  requestRecipientRecovery,
  RECIPIENT_RECOVERY_RESPONSE,
  type RecipientRecoveryDependencies,
} from "../../src/domains/auth/recipientEntrance/recovery";

import {
  hashRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

async function main() {
  let admitted = true;
  let eligible = true;
  let transportReady = true;
  let limiterFailure = false;
  let deliveryThrows = false;

  let outcome: "accepted" | "failed" | "unknown" =
    "accepted";

  let admissions = 0;
  let lookups = 0;
  let claims = 0;
  let deliveries = 0;
  let retirements = 0;

  let persistedHash = "";
  let deliveredCredential = "";

  const dependencies: RecipientRecoveryDependencies = {
    async admitRequest() {
      admissions++;

      if (limiterFailure) {
        throw new Error("SYNTHETIC_LIMITER_FAILURE");
      }

      return admitted;
    },

    transportReady() {
      return transportReady;
    },

    issuance: {
      async resolveEligibleRecipient(input) {
        lookups++;

        return eligible
          ? {
              userId: "synthetic-recipient",
              email: input.email,
            }
          : null;
      },

      async claimChallenge(input) {
        claims++;
        persistedHash = input.credentialHash;
        return true;
      },
    },

    async deliver(input) {
      deliveries++;
      deliveredCredential = input.credential;

      assert.equal(
        hashRecipientEntranceCredential(input.credential),
        persistedHash,
      );

      if (deliveryThrows) {
        throw new Error("SYNTHETIC_PROVIDER_FAILURE");
      }

      return outcome;
    },

    async retireUndelivered(input) {
      retirements++;

      assert.equal(
        hashRecipientEntranceCredential(input.credential),
        persistedHash,
      );
    },
  };

  const input = {
    email: "recipient@example.test",
    destination: "/french-ward/profile/edition-04",
    requestOrigin: "synthetic-origin",
    now: new Date(),
  };

  async function request(
    overrides: Partial<typeof input> = {},
  ) {
    const response = await requestRecipientRecovery(
      dependencies,
      { ...input, ...overrides },
    );

    assert.deepEqual(
      response,
      RECIPIENT_RECOVERY_RESPONSE,
    );

    return response;
  }

  admitted = false;

  await request();

  assert.equal(lookups, 0);
  assert.equal(claims, 0);
  assert.equal(deliveries, 0);

  console.log("PASS_RECOVERY_ADMISSION_BEFORE_LOOKUP");

  admitted = true;
  limiterFailure = true;

  await request();

  assert.equal(lookups, 0);

  limiterFailure = false;

  console.log("PASS_RECOVERY_LIMITER_FAIL_CLOSED");

  await request({ email: "invalid" });
  await request({ destination: "/admin" });

  assert.equal(admissions, 4);
  assert.equal(lookups, 0);

  console.log("PASS_RECOVERY_INVALID_REQUEST_PROTECTION");

  eligible = false;

  await request();

  assert.equal(lookups, 1);
  assert.equal(claims, 0);
  assert.equal(deliveries, 0);

  console.log("PASS_RECOVERY_INELIGIBLE_NEUTRAL_RESPONSE");

  eligible = true;
  transportReady = false;

  await request();

  assert.equal(lookups, 1);
  assert.equal(claims, 0);

  transportReady = true;

  console.log("PASS_RECOVERY_UNAVAILABLE_TRANSPORT_DENIAL");

  const response = await request();

  assert.equal(claims, 1);
  assert.equal(deliveries, 1);
  assert.equal(retirements, 0);

  assert.ok(deliveredCredential);

  assert.ok(
    !JSON.stringify(response).includes(deliveredCredential),
  );

  console.log("PASS_RECOVERY_CREDENTIAL_NONDISCLOSURE");

  outcome = "failed";

  await request();

  assert.equal(retirements, 1);

  console.log("PASS_RECOVERY_DEFINITE_FAILURE_RETIREMENT");

  outcome = "unknown";

  await request();

  assert.equal(retirements, 1);

  console.log("PASS_RECOVERY_AMBIGUOUS_DELIVERY_PRESERVED");

  deliveryThrows = true;

  await request();

  assert.equal(retirements, 1);

  console.log("PASS_RECOVERY_PROVIDER_EXCEPTION_NEUTRALITY");

  console.log("PASS_RECOVERY_REGRESSION_GROUPS_9_OF_9");
}

main().catch(error => {
  console.error(
    "RECOVERY_QUALIFICATION_FAILED",
    error?.code ?? error?.name ?? "UNKNOWN",
  );

  process.exitCode = 1;
});
