import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

import { prisma } from "../../src/infrastructure/db/prisma";

import {
  generateRecipientEntranceCredential,
  hashRecipientEntranceCredential,
  RECIPIENT_ENTRANCE_POLICY,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  containRecipientSession,
} from "../../src/domains/auth/recipientEntrance/sessionContainment";

import {
  integrateRecipientConfirmation,
} from "../../src/domains/auth/recipientEntrance/confirmationIntegration";

import {
  signRecipientSession,
} from "../../src/domains/auth/recipientEntrance/sessionSigning";

import type {
  RedeemedRecipientSession,
} from "../../src/domains/auth/recipientEntrance/confirmationFinality";

const destination =
  "/french-ward/profile/edition-04";

const rootSecret = randomBytes(32);

const db = new URL(
  process.env.DATABASE_URL ?? "",
);

assert.equal(
  process.env.ENTRANCE_REHEARSAL,
  "1",
);

assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.username, "entrance_test");
assert.equal(db.pathname, "/entrance_rehearsal");

assert.equal(
  process.env.DATABASE_URL,
  process.env.DIRECT_URL,
);

async function fixture(label: string) {
  const now = new Date();

  const credential =
    generateRecipientEntranceCredential();

  const user = await prisma.user.create({
    data: {
      username: `containment-${label}`,
      email: `${label}@example.test`,
      passwordHash: "synthetic-disabled",
      viewedDocs: [],
    },
  });

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      tokenId: randomBytes(24).toString("hex"),
      status: "active",
      authenticationMethod:
        "RECIPIENT_EMAIL_LINK",
      expiresAt: new Date(
        now.getTime() + 600000,
      ),
    },
  });

  assert.ok(session.tokenId);
  assert.ok(session.expiresAt);

  const challenge =
    await prisma.recipientEntranceChallenge.create({
      data: {
        credentialHash:
          hashRecipientEntranceCredential(
            credential,
          ),
        policy: RECIPIENT_ENTRANCE_POLICY,
        userId: user.id,
        recipientEmail: user.email,
        destination,
        issuedAt: new Date(
          now.getTime() - 1000,
        ),
        expiresAt: new Date(
          now.getTime() + 599000,
        ),
        consumedAt: now,
        sessionId: session.id,
      },
    });

  const binding: RedeemedRecipientSession = {
    sessionId: session.id,
    tokenId: session.tokenId,
    userId: user.id,
    email: user.email,
    destination,
    expiresAt: session.expiresAt,
  };

  return {
    credential,
    user,
    session,
    challenge,
    binding,
  };
}

async function persisted(id: string) {
  return prisma.session.findUniqueOrThrow({
    where: { id },
  });
}

function request(credential: string) {
  return new Request(
    "https://axpt.io/api/auth/entrance/confirm",
    {
      method: "POST",
      headers: {
        origin: "https://axpt.io",
        "content-type": "application/json",
      },
      body: JSON.stringify({ credential }),
    },
  );
}

async function main() {
  const target = await fixture("target");
  const unrelated = await fixture("unrelated");
  const protectedFixture =
    await fixture("protected");

  const conventional =
    await prisma.session.create({
      data: {
        userId: target.user.id,
        tokenId:
          randomBytes(24).toString("hex"),
        status: "active",
        authenticationMethod: "LEGACY",
        expiresAt: new Date(
          Date.now() + 600000,
        ),
      },
    });

  assert.equal(
    await containRecipientSession(
      target.binding,
    ),
    true,
  );

  const contained =
    await persisted(target.session.id);

  assert.ok(contained.invalidatedAt);

  assert.deepEqual(
    contained,
    {
      ...target.session,
      invalidatedAt: contained.invalidatedAt,
    },
  );

  console.log("PASS_CT_DB01_EXACT_INVALIDATION");

  assert.deepEqual(
    await prisma.recipientEntranceChallenge
      .findUniqueOrThrow({
        where: { id: target.challenge.id },
      }),
    target.challenge,
  );

  console.log("PASS_CT_DB02_CONSUMED_CHALLENGE_PRESERVED");

  assert.deepEqual(
    await persisted(unrelated.session.id),
    unrelated.session,
  );

  console.log("PASS_CT_DB03_UNRELATED_RECIPIENT_PRESERVED");

  assert.deepEqual(
    await persisted(conventional.id),
    conventional,
  );

  console.log("PASS_CT_DB04_CONVENTIONAL_SESSION_PRESERVED");

  assert.equal(
    await containRecipientSession(
      target.binding,
    ),
    true,
  );

  assert.deepEqual(
    await persisted(target.session.id),
    contained,
  );

  console.log("PASS_CT_DB05_IDEMPOTENT_CONTAINMENT");

  const invalidBindings = [
    {
      label: "CT_DB06_TOKEN_BINDING",
      binding: {
        ...protectedFixture.binding,
        tokenId: unrelated.binding.tokenId,
      },
    },
    {
      label: "CT_DB07_RECIPIENT_BINDING",
      binding: {
        ...protectedFixture.binding,
        userId: unrelated.binding.userId,
        email: unrelated.binding.email,
      },
    },
    {
      label: "CT_DB08_DESTINATION_BINDING",
      binding: {
        ...protectedFixture.binding,
        destination: "/chambers/komaas",
      },
    },
    {
      label: "CT_DB09_EXPIRY_BINDING",
      binding: {
        ...protectedFixture.binding,
        expiresAt: new Date(
          protectedFixture.binding
            .expiresAt.getTime() + 1000,
        ),
      },
    },
  ];

  for (const test of invalidBindings) {
    assert.equal(
      await containRecipientSession(
        test.binding,
      ),
      false,
    );

    assert.deepEqual(
      await persisted(
        protectedFixture.session.id,
      ),
      protectedFixture.session,
    );

    console.log(`PASS_${test.label}`);
  }

  const concurrent =
    await fixture("concurrent");

  const results = await Promise.all(
    Array.from(
      { length: 8 },
      () => containRecipientSession(
        concurrent.binding,
      ),
    ),
  );

  assert.ok(
    results.every(value => value === true),
  );

  assert.ok(
    (await persisted(
      concurrent.session.id,
    )).invalidatedAt,
  );

  console.log("PASS_CT_DB10_CONCURRENT_CONTAINMENT");

  const signingFailure =
    await fixture("signing-failure");

  const signingResult =
    await integrateRecipientConfirmation(
      request(signingFailure.credential),
      {
        redeem: async () =>
          signingFailure.binding,

        async sign() {
          throw new Error(
            "SYNTHETIC_SIGNING_FAILURE",
          );
        },

        invalidate: containRecipientSession,
        now: () => new Date(),
      },
    );

  assert.equal(
    signingResult.disposition,
    "DENIED",
  );

  assert.equal(
    signingResult.response.headers.has(
      "set-cookie",
    ),
    false,
  );

  assert.ok(
    (await persisted(
      signingFailure.session.id,
    )).invalidatedAt,
  );

  console.log("PASS_CT_DB11_SIGNING_FAILURE_PERSISTED_CONTAINMENT");

  const responseFailure =
    await fixture("response-failure");

  const responseResult =
    await integrateRecipientConfirmation(
      request(responseFailure.credential),
      {
        redeem: async () =>
          responseFailure.binding,

        sign: value =>
          signRecipientSession(
            rootSecret,
            {
              userId: value.userId,
              email: value.email,
              tokenId: value.tokenId,
              expiresAt: value.expiresAt,
            },
          ),

        invalidate: containRecipientSession,

        buildResponse() {
          throw new Error(
            "SYNTHETIC_RESPONSE_FAILURE",
          );
        },

        now: () => new Date(),
      },
    );

  assert.equal(
    responseResult.disposition,
    "DENIED",
  );

  assert.equal(
    responseResult.response.headers.has(
      "set-cookie",
    ),
    false,
  );

  assert.ok(
    (await persisted(
      responseFailure.session.id,
    )).invalidatedAt,
  );

  assert.deepEqual(
    await persisted(unrelated.session.id),
    unrelated.session,
  );

  assert.deepEqual(
    await persisted(conventional.id),
    conventional,
  );

  console.log("PASS_CT_DB12_RESPONSE_FAILURE_PERSISTED_CONTAINMENT");

  console.log(
    "PASS_CONTAINMENT_DATABASE_GROUPS_12_OF_12",
  );
}

main()
  .catch(error => {
    console.error(
      "CONTAINMENT_QUALIFICATION_FAILED",
      error?.code ??
        error?.name ??
        "UNKNOWN",
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
