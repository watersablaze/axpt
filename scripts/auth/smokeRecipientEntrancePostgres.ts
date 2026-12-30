import assert from "node:assert/strict";

import { prisma } from "../../src/infrastructure/db/prisma";

import {
  createRecipientEntranceAdapters,
} from "../../src/domains/auth/recipientEntrance/transactionalAdapter";

import {
  issueRecipientEntrance,
  redeemRecipientEntrance,
} from "../../src/domains/auth/recipientEntrance/authentication";

import {
  hashRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  permitsConventionalSession,
  resolveRecipientSessionBinding,
} from "../../src/domains/auth/recipientEntrance/sessionPolicy";

const destination = "/french-ward/profile/edition-04";
const userId = "entrance-synthetic-recipient";
const email = "recipient@example.test";

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? "");

  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/entrance_rehearsal");
  assert.equal(url.username, "entrance_test");

  await prisma.user.create({
    data: {
      id: userId,
      username: userId,
      email,
      passwordHash: "synthetic-disabled",
      viewedDocs: [],
    },
  });

  let authority = true;

  const adapters = createRecipientEntranceAdapters(
    async (tx, input) => {
      const user = await tx.user.findUnique({
        where: { id: input.userId },
        select: { email: true },
      });

      return (
        authority &&
        input.userId === userId &&
        user?.email === input.email &&
        input.destination === destination
      );
    },
  );

  const issue = () =>
    issueRecipientEntrance(adapters.issuance, {
      email,
      destination,
      now: new Date(),
    });

  const redeem = (credential: string) =>
    redeemRecipientEntrance(adapters.redemption, {
      credential,
      now: new Date(),
    });

  async function ageIssuance() {
    await prisma.recipientEntranceChallenge.updateMany({
      where: { userId },
      data: {
        issuedAt: new Date(Date.now() - 120_000),
      },
    });
  }

  const first = await issue();
  assert.ok(first);

  const stored =
    await prisma.recipientEntranceChallenge.findUniqueOrThrow({
      where: {
        credentialHash:
          hashRecipientEntranceCredential(first.credential),
      },
    });

  assert.ok(
    !JSON.stringify(stored).includes(first.credential),
  );

  console.log("PASS_DB03_HASH_ONLY_PERSISTENCE");

  await ageIssuance();

  const competing = await Promise.all(
    Array.from({ length: 4 }, () => issue()),
  );

  const winners = competing.filter(
    (r): r is NonNullable<typeof r> => r !== null,
  );

  assert.equal(winners.length, 1);

  console.log("PASS_DB04_CONCURRENT_ISSUANCE");

  const replacement = winners[0];

  const retired =
    await prisma.recipientEntranceChallenge.findUniqueOrThrow({
      where: { id: stored.id },
    });

  assert.ok(retired.revokedAt);
  assert.equal(await redeem(first.credential), null);

  console.log("PASS_DB05_REPLACEMENT_FINALITY");

  const redemptions = await Promise.all(
    Array.from({ length: 4 }, () =>
      redeem(replacement.credential),
    ),
  );

  const sessions = redemptions.filter(
    (r): r is NonNullable<typeof r> => r !== null,
  );

  assert.equal(sessions.length, 1);

  const result = sessions[0];

  assert.equal(
    await prisma.session.count({
      where: {
        userId,
        authenticationMethod: "RECIPIENT_EMAIL_LINK",
      },
    }),
    1,
  );

  console.log("PASS_DB06_CONCURRENT_REDEMPTION");

  await ageIssuance();

  const rollback = await issue();
  assert.ok(rollback);

  const rollbackHash =
    hashRecipientEntranceCredential(rollback.credential);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE "Session"
    ADD CONSTRAINT entrance_test_reject_session
    CHECK (
      "authenticationMethod" <> 'RECIPIENT_EMAIL_LINK'
      OR "userId" <> 'entrance-synthetic-recipient'
    ) NOT VALID
  `);

  try {
    await assert.rejects(redeem(rollback.credential));

    const unconsumed =
      await prisma.recipientEntranceChallenge.findUniqueOrThrow({
        where: { credentialHash: rollbackHash },
      });

    assert.equal(unconsumed.consumedAt, null);
    assert.equal(unconsumed.sessionId, null);

    console.log("PASS_DB07_TRANSACTION_ROLLBACK");
  } finally {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Session"
      DROP CONSTRAINT entrance_test_reject_session
    `);
  }

  await prisma.user.update({
    where: { id: userId },
    data: { email: "changed@example.test" },
  });

  assert.equal(await redeem(rollback.credential), null);

  await prisma.user.update({
    where: { id: userId },
    data: { email },
  });

  console.log("PASS_DB08_CHANGED_IDENTITY_DENIAL");

  authority = false;

  assert.equal(await redeem(rollback.credential), null);
  assert.equal(await issue(), null);

  authority = true;

  console.log("PASS_DB09_WITHDRAWN_AUTHORITY_DENIAL");

  await prisma.recipientEntranceChallenge.update({
    where: { credentialHash: rollbackHash },
    data: {
      expiresAt: new Date(Date.now() - 1000),
    },
  });

  assert.equal(await redeem(rollback.credential), null);
  assert.equal(await redeem(first.credential), null);

  console.log("PASS_DB10_EXPIRED_AND_REVOKED_DENIAL");

  const session =
    await prisma.session.findUniqueOrThrow({
      where: { id: result.sessionId },
      include: { recipientEntranceChallenge: true },
    });

  assert.equal(
    permitsConventionalSession(session.authenticationMethod),
    false,
  );

  console.log("PASS_DB11_PERSISTED_METHOD_POLICY");

  assert.ok(session.expiresAt);

  assert.ok(result.expiresAt instanceof Date);

  assert.equal(
    result.expiresAt.getTime(),
    session.expiresAt.getTime(),
  );

  assert.equal(
    result.expiresAt.getTime() -
      session.startedAt.getTime(),
    7 * 24 * 60 * 60 * 1000,
  );

  console.log("PASS_DB15_PERSISTED_EXPIRY_PROJECTION");

  const evidence = {
    ...session,
    expiresAt: session.expiresAt,
  };

  const binding = {
    userId,
    email,
    destination,
    now: new Date(),
  };

  assert.ok(resolveRecipientSessionBinding(evidence, binding));

  assert.equal(
    resolveRecipientSessionBinding(evidence, {
      ...binding,
      destination: "/chambers/komaas",
    }),
    null,
  );

  console.log("PASS_DB13_EXACT_DESTINATION_POLICY");

  const invalidated = await prisma.session.update({
    where: { id: session.id },
    data: { invalidatedAt: new Date() },
    include: { recipientEntranceChallenge: true },
  });

  assert.ok(invalidated.expiresAt);

  assert.equal(
    resolveRecipientSessionBinding(
      { ...invalidated, expiresAt: invalidated.expiresAt },
      binding,
    ),
    null,
  );

  assert.equal(
    resolveRecipientSessionBinding(
      {
        ...evidence,
        expiresAt: new Date(Date.now() - 1000),
      },
      binding,
    ),
    null,
  );

  console.log("PASS_DB12_SESSION_FINALITY_POLICY");

  console.log("PASS_CONCURRENT_OPERATIONS_CONTROLLED");
}

main()
  .catch(error => {
    console.error(
      "TRANSACTIONAL_REHEARSAL_FAILED",
      error?.code ?? error?.name ?? "UNKNOWN",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
