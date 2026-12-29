import assert from "node:assert/strict";

import {
  issueRecipientEntrance,
  redeemRecipientEntrance,
  type RecipientEntranceChallenge,
} from "../../src/domains/auth/recipientEntrance/authentication";

async function main() {
  const now = new Date("2026-12-22T00:00:00Z");
  const email = "recipient@example.test";
  const destination = "/chambers/komaas";

  let challenge: RecipientEntranceChallenge | null = null;
  let eligible = true;
  let claims = 0;
  let sessions = 0;

  const issuance = {
    async resolveEligibleRecipient() {
      return eligible
        ? { userId: "synthetic-recipient", email }
        : null;
    },

    async claimChallenge(
      input: Omit<
        RecipientEntranceChallenge,
        "id" | "consumedAt" | "revokedAt" | "sessionId"
      > & { issuedAt: Date },
    ) {
      if (challenge) return false;

      claims++;

      challenge = {
        ...input,
        id: "synthetic-challenge",
        consumedAt: null,
        revokedAt: null,
        sessionId: null,
      };

      return true;
    },
  };

  const redemption = {
    async findChallenge(hash: string) {
      return challenge?.credentialHash === hash
        ? { ...challenge }
        : null;
    },

    async redeemAtomically(input: {
      challengeId: string;
      credentialHash: string;
      expectedUserId: string;
      expectedEmail: string;
      expectedDestination: string;
      now: Date;
    }) {
      if (
        !eligible ||
        !challenge ||
        challenge.id !== input.challengeId ||
        challenge.credentialHash !== input.credentialHash ||
        challenge.userId !== input.expectedUserId ||
        challenge.recipientEmail !== input.expectedEmail ||
        challenge.destination !== input.expectedDestination ||
        challenge.consumedAt ||
        challenge.revokedAt ||
        challenge.sessionId ||
        challenge.expiresAt <= input.now
      ) {
        return null;
      }

      sessions++;

      challenge.consumedAt = input.now;
      challenge.sessionId = "synthetic-session";

      return {
        sessionId: "synthetic-session",
        tokenId: "synthetic-token",
        userId: challenge.userId,
        email: challenge.recipientEmail,
        destination: challenge.destination,
        expiresAt: new Date(
          input.now.getTime() + 7 * 24 * 60 * 60 * 1000,
        ),
      };
    },
  };

  assert.equal(
    await issueRecipientEntrance(issuance, {
      email,
      destination: "/admin/control-center",
      now,
    }),
    null,
  );

  eligible = false;

  assert.equal(
    await issueRecipientEntrance(issuance, {
      email, destination, now,
    }),
    null,
  );

  eligible = true;

  const issued = await issueRecipientEntrance(
    issuance,
    { email, destination, now },
  );

  assert.ok(issued);
  assert.equal(claims, 1);
  assert.ok(challenge);

  assert.equal(
    JSON.stringify(challenge).includes(issued.credential),
    false,
  );

  assert.equal(
    await issueRecipientEntrance(issuance, {
      email, destination, now,
    }),
    null,
  );

  assert.equal(
    await redeemRecipientEntrance(redemption, {
      credential: "invalid",
      now,
    }),
    null,
  );

  assert.equal(
    await redeemRecipientEntrance(redemption, {
      credential: issued.credential,
      now: issued.expiresAt,
    }),
    null,
  );

  eligible = false;

  assert.equal(
    await redeemRecipientEntrance(redemption, {
      credential: issued.credential,
      now,
    }),
    null,
  );

  eligible = true;

  const results = await Promise.all([
    redeemRecipientEntrance(redemption, {
      credential: issued.credential, now,
    }),
    redeemRecipientEntrance(redemption, {
      credential: issued.credential, now,
    }),
  ]);

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(sessions, 1);

  assert.equal(
    await redeemRecipientEntrance(redemption, {
      credential: issued.credential,
      now,
    }),
    null,
  );

  console.log("PASS_DESTINATION_REJECTION");
  console.log("PASS_INELIGIBLE_ISSUANCE_DENIAL");
  console.log("PASS_HASH_ONLY_PERSISTENCE_CONTRACT");
  console.log("PASS_DUPLICATE_ISSUANCE_CONTRACT");
  console.log("PASS_INVALID_CREDENTIAL_DENIAL");
  console.log("PASS_EXPIRED_CREDENTIAL_DENIAL");
  console.log("PASS_ELIGIBILITY_REVALIDATION_CONTRACT");
  console.log("PASS_SIMULATED_CONCURRENT_REDEMPTION");
  console.log("PASS_CONSUMED_CREDENTIAL_DENIAL");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
