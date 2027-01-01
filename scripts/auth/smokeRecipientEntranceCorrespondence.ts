import assert from "node:assert/strict";

import {
  generateRecipientEntranceCredential,
  hashRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  renderRecipientEntranceCorrespondence,
  createRecipientEntranceDelivery,
  type EntranceMail,
  type EntranceMailResult,
} from "../../src/domains/auth/recipientEntrance/correspondence";

import {
  createExactChallengeRetirement,
} from "../../src/domains/auth/recipientEntrance/challengeRetirement";

async function main() {
  const credential =
    generateRecipientEntranceCredential();

  const now = new Date();

  const expiresAt = new Date(
    now.getTime() + 600_000,
  );

  const input = {
    credential,
    now,
    expiresAt,
  };

  const rendered =
    renderRecipientEntranceCorrespondence(input);

  assert.ok(rendered);

  const url = new URL(
    `https://axpt.io/entrance/confirm#${credential}`,
  );

  assert.ok(
    rendered.text.includes(url.toString()),
  );

  assert.ok(
    rendered.html.includes(url.toString()),
  );

  assert.equal(url.search, "");
  assert.equal(url.hash, `#${credential}`);

  console.log("PASS_CANONICAL_FRAGMENT_CORRESPONDENCE");

  assert.equal(
    renderRecipientEntranceCorrespondence({
      ...input,
      credential: "invalid",
    }),
    null,
  );

  assert.equal(
    renderRecipientEntranceCorrespondence({
      ...input,
      expiresAt: now,
    }),
    null,
  );

  console.log("PASS_INVALID_AND_EXPIRED_LINK_DENIAL");

  let sends = 0;
  let from: string | null = "AXPT <sender@example.test>";
  let throws = false;

  let providerResult: EntranceMailResult = {
    data: { id: "synthetic-delivery" },
  };

  const deliver = createRecipientEntranceDelivery({
    sender: () => from,
    now: () => now,

    async send(mail: EntranceMail) {
      sends++;

      assert.equal(
        mail.to,
        "recipient@example.test",
      );

      assert.ok(
        mail.text.includes(url.toString()),
      );

      if (throws) {
        throw new Error("SYNTHETIC_PROVIDER_ERROR");
      }

      return providerResult;
    },
  });

  const mailInput = {
    email: "recipient@example.test",
    credential,
    expiresAt,
  };

  assert.equal(
    await deliver(mailInput),
    "accepted",
  );

  assert.equal(sends, 1);

  console.log("PASS_PROVIDER_ACCEPTANCE");

  from = null;

  assert.equal(
    await deliver(mailInput),
    "failed",
  );

  assert.equal(sends, 1);

  from = "AXPT <sender@example.test>";

  console.log("PASS_PRETRANSPORT_FAILURE_FINALITY");

  providerResult = {
    error: { name: "synthetic-provider-error" },
  };

  assert.equal(
    await deliver(mailInput),
    "unknown",
  );

  console.log("PASS_UNQUALIFIED_PROVIDER_RESULT_PRESERVED");

  throws = true;

  assert.equal(
    await deliver(mailInput),
    "unknown",
  );

  console.log("PASS_PROVIDER_EXCEPTION_PRESERVED");

  const calls: unknown[] = [];

  const retire = createExactChallengeRetirement(
    async request => {
      calls.push(request);

      assert.equal(
        request.where.credentialHash,
        hashRecipientEntranceCredential(credential),
      );

      assert.equal(
        request.where.recipientEmail,
        mailInput.email,
      );

      assert.equal(
        request.where.destination,
        "/french-ward/profile/edition-04",
      );

      assert.equal(request.where.consumedAt, null);
      assert.equal(request.where.revokedAt, null);
      assert.equal(request.where.sessionId, null);

      assert.ok(
        !JSON.stringify(request).includes(credential),
      );

      return { count: 1 };
    },
  );

  const retirement = {
    credential,
    email: mailInput.email,
    destination: "/french-ward/profile/edition-04",
    now,
  };

  await retire(retirement);

  assert.equal(calls.length, 1);

  console.log("PASS_EXACT_HASH_ONLY_RETIREMENT_CONTRACT");

  await retire({
    ...retirement,
    credential: "invalid",
  });

  await retire({
    ...retirement,
    destination: "/admin",
  });

  assert.equal(calls.length, 1);

  console.log("PASS_INVALID_RETIREMENT_DENIAL");

  const alreadyRetired =
    createExactChallengeRetirement(
      async () => ({ count: 0 }),
    );

  await alreadyRetired(retirement);

  console.log("PASS_RETIREMENT_IDEMPOTENCY_CONTRACT");

  console.log(
    "PASS_CORRESPONDENCE_REGRESSION_GROUPS_9_OF_9",
  );
}

main().catch(error => {
  console.error(
    "CORRESPONDENCE_QUALIFICATION_FAILED",
    error?.code ?? error?.name ?? "UNKNOWN",
  );

  process.exitCode = 1;
});
