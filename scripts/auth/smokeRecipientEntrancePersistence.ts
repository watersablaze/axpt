import assert from "node:assert/strict";

import { prisma } from "../../src/infrastructure/db/prisma";

import {
  SIGNING_SECRET,
} from "../../src/infrastructure/env/secrets";

import {
  admitRecipientRecoveryRequest,
  retireExpiredAdmissionWindows,
} from "../../src/domains/auth/recipientEntrance/admissionAdapter";

import {
  buildAdmissionCounters,
  hashAdmissionSubject,
} from "../../src/domains/auth/recipientEntrance/admissionPolicy";

import {
  createExactChallengeRetirement,
} from "../../src/domains/auth/recipientEntrance/challengeRetirement";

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

const destination =
  "/french-ward/profile/edition-04";

const userId =
  "entrance-persistence-recipient";

const email =
  "persistence@example.test";

const windows =
  prisma.recipientEntranceRequestWindow;

async function main() {
  const db = new URL(
    process.env.DATABASE_URL ?? "",
  );

  assert.equal(db.hostname, "127.0.0.1");
  assert.equal(db.pathname, "/entrance_rehearsal");
  assert.equal(db.username, "entrance_test");

  assert.equal(
    process.env.ENTRANCE_REHEARSAL,
    "1",
  );

  assert.equal(
    new TextDecoder().decode(SIGNING_SECRET),
    process.env.SIGNING_SECRET,
  );

  assert.ok(SIGNING_SECRET.byteLength >= 32);

  console.log("PASS_SYNTHETIC_SECRET_CONTRACT");

  assert.equal(await windows.count(), 0);

  console.log("PASS_ADM_DB01_ADDITIVE_PERSISTENCE");

  const request = (
    address: string,
    network: string,
  ) =>
    admitRecipientRecoveryRequest({
      email: address,
      destination,
      requestOrigin: network,
      now: new Date(),
    });

  /*
   * Avoid crossing a fixed-window boundary
   * during the concurrent threshold assertions.
   */
  const remaining =
    900_000 - (Date.now() % 900_000);

  if (remaining < 60_000) {
    throw new Error(
      "REHEARSAL_TOO_CLOSE_TO_WINDOW_BOUNDARY",
    );
  }

  const emailResults = await Promise.all(
    Array.from(
      { length: 8 },
      (_, i) =>
        request(
          "shared@example.test",
          `email-test-network-${i}`,
        ),
    ),
  );

  assert.equal(
    emailResults.filter(Boolean).length,
    3,
  );

  console.log("PASS_ADM_DB02_CONCURRENT_EMAIL_LIMIT");

  const networkResults = await Promise.all(
    Array.from(
      { length: 25 },
      (_, i) =>
        request(
          `network-test-${i}@example.test`,
          "shared-network",
        ),
    ),
  );

  assert.equal(
    networkResults.filter(Boolean).length,
    20,
  );

  console.log("PASS_ADM_DB03_CONCURRENT_NETWORK_LIMIT");

  const emailHash = hashAdmissionSubject(
    SIGNING_SECRET,
    "EMAIL",
    "shared@example.test",
  );

  const networkHash = hashAdmissionSubject(
    SIGNING_SECRET,
    "NETWORK",
    "shared-network",
  );

  const emailCounter = await windows.findFirstOrThrow({
    where: {
      scope: "EMAIL",
      subjectHash: emailHash,
    },
  });

  const networkCounter =
    await windows.findFirstOrThrow({
      where: {
        scope: "NETWORK",
        subjectHash: networkHash,
      },
    });

  assert.equal(emailCounter.requestCount, 4);
  assert.equal(networkCounter.requestCount, 21);

  console.log("PASS_ADM_DB04_REJECTION_ACCOUNTING");
  console.log("PASS_ADM_DB08_COUNTER_SATURATION");

  const before = await windows.count({
    where: { scope: "EMAIL" },
  });

  assert.equal(
    await request(
      "saturated-network-new@example.test",
      "shared-network",
    ),
    false,
  );

  assert.equal(
    await windows.count({
      where: { scope: "EMAIL" },
    }),
    before,
  );

  console.log("PASS_ADM_DB05_NETWORK_GROWTH_BOUNDARY");

  assert.equal(
    await request(
      "independent@example.test",
      "independent-network",
    ),
    true,
  );

  assert.equal(
    await request(
      "shared@example.test",
      "another-independent-network",
    ),
    false,
  );

  console.log("PASS_ADM_DB06_INDEPENDENT_LOCALITIES");

  /*
   * Simulate a saturated preceding window
   * without changing the application clock.
   */
  const rollover = buildAdmissionCounters(
    SIGNING_SECRET,
    {
      email: "rollover@example.test",
      requestOrigin: "rollover-network",
      now: new Date(Date.now() - 900_000),
    },
  );

  assert.ok(rollover);

  for (const counter of rollover) {
    await windows.create({
      data: {
        scope: counter.scope,
        subjectHash: counter.subjectHash,
        windowStartedAt: counter.windowStartedAt,
        expiresAt: counter.expiresAt,
        requestCount: counter.limit + 1,
      },
    });
  }

  assert.equal(
    await request(
      "rollover@example.test",
      "rollover-network",
    ),
    true,
  );

  console.log("PASS_ADM_DB07_WINDOW_ROLLOVER");

  const activeCount = await windows.count();

  for (let i = 0; i < 3; i++) {
    await windows.create({
      data: {
        scope: "EMAIL",
        subjectHash: hashAdmissionSubject(
          SIGNING_SECRET,
          "EMAIL",
          `expired-${i}@example.test`,
        ),
        windowStartedAt: new Date(
          Date.now() - 172_800_000,
        ),
        expiresAt: new Date(
          Date.now() - 86_400_000,
        ),
        requestCount: 1,
      },
    });
  }

  assert.equal(
    await retireExpiredAdmissionWindows(2),
    2,
  );

  assert.equal(
    await retireExpiredAdmissionWindows(2),
    1,
  );

  assert.equal(
    await retireExpiredAdmissionWindows(2),
    0,
  );

  console.log("PASS_ADM_DB09_BOUNDED_RETIREMENT");

  assert.equal(
    await windows.count(),
    activeCount,
  );

  console.log("PASS_ADM_DB10_ACTIVE_RECORD_PRESERVATION");

  /*
   * Confined failure injection against
   * the disposable database only.
   */
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "RecipientEntranceRequestWindow"
    ADD CONSTRAINT entrance_test_reject_admission
    CHECK ("requestCount" < 0) NOT VALID
  `);

  try {
    assert.equal(
      await request(
        "failure@example.test",
        "failure-network",
      ),
      false,
    );

    assert.equal(
      await windows.count(),
      activeCount,
    );

    console.log("PASS_ADM_DB11_PERSISTENCE_FAIL_CLOSED");
  } finally {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "RecipientEntranceRequestWindow"
      DROP CONSTRAINT entrance_test_reject_admission
    `);
  }

  await prisma.user.create({
    data: {
      id: userId,
      username: userId,
      email,
      passwordHash: "synthetic-disabled",
      viewedDocs: [],
    },
  });

  const adapters =
    createRecipientEntranceAdapters(
      async (tx, input) => {
        const user = await tx.user.findUnique({
          where: { id: input.userId },
          select: { email: true },
        });

        return (
          input.userId === userId &&
          user?.email === input.email &&
          input.destination === destination
        );
      },
    );

  const issue = () =>
    issueRecipientEntrance(
      adapters.issuance,
      {
        email,
        destination,
        now: new Date(),
      },
    );

  const redeem = (credential: string) =>
    redeemRecipientEntrance(
      adapters.redemption,
      {
        credential,
        now: new Date(),
      },
    );

  const retire =
    createExactChallengeRetirement(
      async input =>
        prisma.recipientEntranceChallenge.updateMany(
          input,
        ),
    );

  const retireCredential = (credential: string) =>
    retire({
      credential,
      email,
      destination,
      now: new Date(),
    });

  const readChallenge = (credential: string) =>
    prisma.recipientEntranceChallenge.findUniqueOrThrow({
      where: {
        credentialHash:
          hashRecipientEntranceCredential(
            credential,
          ),
      },
    });

  const ageIssuance = () =>
    prisma.recipientEntranceChallenge.updateMany({
      where: { userId },
      data: {
        issuedAt: new Date(Date.now() - 120_000),
      },
    });

  const first = await issue();
  assert.ok(first);

  await retireCredential(first.credential);

  assert.ok(
    (await readChallenge(first.credential)).revokedAt,
  );

  assert.equal(
    await redeem(first.credential),
    null,
  );

  console.log("PASS_RET_DB01_EXACT_RETIREMENT");

  await ageIssuance();

  const old = await issue();
  assert.ok(old);

  await ageIssuance();

  const replacement = await issue();
  assert.ok(replacement);

  await retireCredential(old.credential);

  assert.equal(
    (await readChallenge(replacement.credential)).revokedAt,
    null,
  );

  console.log("PASS_RET_DB02_REPLACEMENT_PRESERVATION");

  const session = await redeem(
    replacement.credential,
  );

  assert.ok(session);

  await retireCredential(
    replacement.credential,
  );

  const consumed = await readChallenge(
    replacement.credential,
  );

  assert.equal(consumed.revokedAt, null);
  assert.equal(consumed.sessionId, session.sessionId);
  assert.ok(consumed.consumedAt);

  const persistedSession =
    await prisma.session.findUniqueOrThrow({
      where: { id: session.sessionId },
    });

  assert.equal(
    persistedSession.invalidatedAt,
    null,
  );

  console.log("PASS_RET_DB03_CONSUMED_SESSION_PRESERVATION");

  await ageIssuance();

  const competing = await issue();
  assert.ok(competing);

  const [redemption] = await Promise.all([
    redeem(competing.credential),
    retireCredential(competing.credential),
    retireCredential(competing.credential),
  ]);

  const final = await readChallenge(
    competing.credential,
  );

  if (redemption) {
    assert.equal(final.revokedAt, null);
    assert.ok(final.consumedAt);
    assert.equal(
      final.sessionId,
      redemption.sessionId,
    );
  } else {
    assert.ok(final.revokedAt);
    assert.equal(final.consumedAt, null);
    assert.equal(final.sessionId, null);
  }

  console.log("PASS_RET_DB04_CONCURRENT_FINALITY");

  /*
   * Exercise the exact retry classification
   * through the existing authority resolver.
   *
   * This is deterministic P2034 injection,
   * not a naturally occurring SQL conflict.
   */
  let attempts = 0;

  const conflictAdapters =
    createRecipientEntranceAdapters(
      async () => {
        attempts++;

        throw Object.assign(
          new Error("SYNTHETIC_SERIALIZATION_CONFLICT"),
          { code: "P2034" },
        );
      },
    );

  const beforeChallenges =
    await prisma.recipientEntranceChallenge.count({
      where: { userId },
    });

  assert.equal(
    await issueRecipientEntrance(
      conflictAdapters.issuance,
      {
        email,
        destination,
        now: new Date(),
      },
    ),
    null,
  );

  assert.equal(attempts, 3);

  assert.equal(
    await prisma.recipientEntranceChallenge.count({
      where: { userId },
    }),
    beforeChallenges,
  );

  console.log("PASS_DB14_INJECTED_RETRY_EXHAUSTION");

  console.log("PASS_CONSOLIDATED_PERSISTENCE_HARNESS");
}

main()
  .catch(error => {
    console.error(
      "PERSISTENCE_REHEARSAL_FAILED",
      error?.code ?? error?.name ?? "UNKNOWN",
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
