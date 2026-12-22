import * as expiryCredentialModuleStatic from "../../src/domains/auth/recipientEntrance/credential";
import {
  revokeInstitutionalAccessWithClient,
} from "../../src/domains/institutional-access/consumeInstitutionalAccessWithClient";

import {
  revokeInstrumentAuthorityWithClient,
} from "../../src/domains/instruments/commands/revokeInstrumentAuthorityWithClient";

import type {
  Principal,
} from "../../src/domains/auth/types";

import type {
  PrismaClient,
} from "@prisma/client";

import {
  issueRecipientEntrance,
  redeemRecipientEntrance,
} from "../../src/domains/auth/recipientEntrance/authentication";

import {
  createAttributedRecipientEntranceAdapters,
} from "../../src/domains/auth/recipientEntrance/attributedTransactionalAdapter";

import {
  hashRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  signRecipientSession,
} from "../../src/domains/auth/recipientEntrance/sessionSigning";

import {
  verifyAttributedRecipientSessionToken,
} from "../../src/domains/auth/recipientEntrance/attributedRecipientSessionReader";

import {
  SIGNING_SECRET,
} from "../../src/infrastructure/env/secrets";

import { jwtVerify } from "jose";

import assert from "node:assert/strict";

import type {
  RecipientEntranceTransactionClient,
} from "../../src/domains/auth/recipientEntrance/transactionalAdapter";

import type {
  Profile04PublicationReadClient,
} from "../../src/domains/institutions/french-ward/profileEdition04/studioPublication";

import { prisma } from "../../src/infrastructure/db/prisma";

import {
  resolveProfileRecipientAuthority,
} from "../../src/domains/auth/recipientEntrance/profileAuthorityAdapter";

import {
  resolveProfileEntranceResource,
} from "../../src/domains/auth/recipientEntrance/profileAuthority";

import {
  issuedStudioProfile04,
} from "../../src/domains/institutions/french-ward/profileEdition04/studioPublication";

import {
  profile04NativePayload,
  profile04CompositionDigest,
  profile04Reference,
  profile04Edition,
} from "../../src/domains/institutions/french-ward/profileEdition04/issuedIdentity";

import {
  publicationDigest,
} from "../../src/domains/instruments/atelier/nativeContent";

const P03 = "/french-ward/profile";
const P04 = "/french-ward/profile/edition-04";

let groups = 0;

function pass(label: string) {
  groups++;
  console.log("PASS_" + label);
}

async function main() {
  assert.equal(process.env.ENTRANCE_REHEARSAL, "1");

  const db = new URL(process.env.DATABASE_URL ?? "");

  assert.equal(db.hostname, "127.0.0.1");
  assert.equal(db.username, "entrance_test");
  assert.equal(db.pathname, "/entrance_rehearsal");

  assert.equal(
    process.env.DATABASE_URL,
    process.env.DIRECT_URL,
  );

  assert.equal(
    await prisma.institutionalInstrument.count({
      where: { reference: profile04Reference },
    }),
    0,
  );

  const now = new Date();
  const past = new Date(now.getTime() - 60_000);
  const future = new Date(now.getTime() + 3_600_000);

  async function user(label: string) {
    return prisma.user.create({
      data: {
        username: "entrance-profile-" + label,
        email: label + "@example.test",
        passwordHash: "synthetic-disabled",
        viewedDocs: [],
      },
    });
  }

  const issuer = await user("issuer");
  const recipient = await user("recipient");
  const unrelated = await user("unrelated");

  async function grant(destination: string) {
    const resource =
      resolveProfileEntranceResource(destination);

    assert.ok(resource);

    const request =
      await prisma.institutionalAccessRequest.create({
        data: {
          ...resource,
          requesterName: "Synthetic recipient",
          requesterEmail: recipient.email,
          institutionalAffiliation: "Synthetic institution",
          requesterCapacity: "Reviewer",
          purpose: "Disposable qualification",
          status: "APPROVED",
          decidedByUserId: issuer.id,
          decidedAt: past,
        },
      });

    return prisma.institutionalAccessGrant.create({
      data: {
        ...resource,
        requestId: request.id,
        recipientUserId: recipient.id,
        recipientEmail: recipient.email,
        issuedByUserId: issuer.id,
        issuedAt: past,
        expiresAt: future,
      },
    });
  }

  async function allowed(
    destination: string,
    identity = recipient,
  ) {
    return prisma.$transaction(
      (tx: RecipientEntranceTransactionClient) => resolveProfileRecipientAuthority(tx, {
        userId: identity.id,
        email: identity.email,
        destination,
        now: new Date(),
      }),
      { isolationLevel: "Serializable" },
    );
  }

  assert.equal(await allowed(P03), false);
  pass("NO_GRANT_DENIED");

  const g03 = await grant(P03);

  assert.equal(await allowed(P03), true);
  pass("ACTUAL_PROFILE03_GRANT");

  assert.equal(await allowed(P03, unrelated), false);
  pass("UNRELATED_RECIPIENT_DENIED");

  assert.equal(await allowed(P04), false);
  pass("EDITION03_CANNOT_AUTHORIZE_EDITION04");

  await prisma.institutionalAccessGrant.update({
    where: { id: g03.id },
    data: { revokedAt: now },
  });

  assert.equal(await allowed(P03), false);

  await prisma.institutionalAccessGrant.update({
    where: { id: g03.id },
    data: { revokedAt: null },
  });

  pass("REVOKED_GRANT_DENIED");

  await prisma.institutionalAccessGrant.update({
    where: { id: g03.id },
    data: { expiresAt: past },
  });

  assert.equal(await allowed(P03), false);

  await prisma.institutionalAccessGrant.update({
    where: { id: g03.id },
    data: { expiresAt: future },
  });

  pass("EXPIRED_GRANT_DENIED");

  await prisma.institutionalAccessGrant.update({
    where: { id: g03.id },
    data: { issuedAt: future },
  });

  assert.equal(await allowed(P03), false);

  await prisma.institutionalAccessGrant.update({
    where: { id: g03.id },
    data: { issuedAt: past },
  });

  pass("FUTURE_GRANT_DENIED");

  await prisma.institutionalAccessRequest.update({
    where: { id: g03.requestId },
    data: { status: "PENDING" },
  });

  assert.equal(await allowed(P03), false);

  await prisma.institutionalAccessRequest.update({
    where: { id: g03.requestId },
    data: { status: "APPROVED" },
  });

  pass("UNAPPROVED_REQUEST_DENIED");

  await prisma.user.update({
    where: { id: recipient.id },
    data: { email: "changed@example.test" },
  });

  assert.equal(await allowed(P03), false);

  await prisma.user.update({
    where: { id: recipient.id },
    data: { email: recipient.email },
  });

  pass("CHANGED_IDENTITY_DENIED");

  await prisma.user.update({
    where: { id: recipient.id },
    data: { isAdmin: true },
  });

  assert.equal(await allowed(P03), false);

  await prisma.user.update({
    where: { id: recipient.id },
    data: { isAdmin: false },
  });

  pass("PERSISTED_ADMIN_EXCLUSION");

  const role = await prisma.role.create({
    data: {
      key: "ENTRANCE_SYNTHETIC_ROLE",
      label: "Synthetic restricted role",
    },
  });

  const assignment = await prisma.userRole.create({
    data: {
      userId: recipient.id,
      roleId: role.id,
      isActive: true,
    },
  });

  assert.equal(await allowed(P03), false);

  await prisma.userRole.update({
    where: { id: assignment.id },
    data: { isActive: false, revokedAt: now },
  });

  assert.equal(await allowed(P03), true);
  pass("PERSISTED_ACTIVE_ROLE_EXCLUSION");

  const g04 = await grant(P04);

  assert.equal(await allowed(P04), false);
  assert.equal(await allowed(P03), true);
  pass("MISSING_PUBLICATION_DENIED");

  const instrument =
    await prisma.institutionalInstrument.create({
      data: {
        reference: profile04Reference,
        title: "French-Ward Institutional Profile",
        kind: "GENERAL",
        status: "ISSUED",
        currentVersion: profile04Edition,
        createdByUserId: issuer.id,
        parties: {
          create: {
            displayName: "French-Ward, Inc.",
            role: "PRINCIPAL",
            authorityClass: "DOCUMENTARY_INSTRUMENT_ORIGIN",
          },
        },
      },
      include: { parties: true },
    });

  const version = await prisma.instrumentVersion.create({
    data: {
      instrumentId: instrument.id,
      number: profile04Edition,
      status: "ISSUED",
      createdByUserId: issuer.id,
      issuedAt: past,
    },
  });

  const payload = profile04NativePayload({
    instrumentId: instrument.id,
    versionId: version.id,
    title: instrument.title,
    origin: instrument.parties[0].displayName,
  });

  const digest = publicationDigest(payload);

  await prisma.instrumentNativePublication.create({
    data: {
      versionId: version.id,
      mode: "NATIVE",
      profile: "FORMAL",
      payload,
      digest,
      sealedAt: past,
    },
  });

  assert.equal(await allowed(P04), false);
  pass("PUBLICATION_WITHOUT_ISSUANCE_AUTHORITY_DENIED");

  const approval = {
    digest,
    decisionByUserId: issuer.id,
    evidenceReference: "SYNTHETIC-PUBLICATION-DECISION",
    evidenceDigest: "a".repeat(64),
  };

  const decision = await prisma.domainEvent.create({
    data: {
      streamType: "FrenchWardPublicationDecision",
      streamId: version.id,
      eventType: "ISSUE_PROFILE_ED04",
      payload: approval,
    },
  });

  const exactClass = "RESERVED" as const;

  const authority = await prisma.instrumentAuthority.create({
    data: {
      instrumentId: instrument.id,
      authorityKey: "NATIVE_EDITION_ISSUANCE:" + version.id,
      title: "Synthetic native issuance authority",
      authorityClass: exactClass,
      holderPartyId: instrument.parties[0].id,
      action: "ISSUE_NATIVE_EDITION",
      effectiveAt: past,
      createdByUserId: issuer.id,
      conditions: {
        ...approval,
        id: decision.id,
        versionId: version.id,
        edition: profile04Edition,
        compositionDigest: profile04CompositionDigest,
      },
    },
  });

  const publication = await prisma.$transaction(
    (tx: Profile04PublicationReadClient) => issuedStudioProfile04(tx),
    { isolationLevel: "Serializable" },
  );

  assert.equal(publication?.digest, digest);
  assert.equal(await allowed(P04), true);
  pass("ACTUAL_ISSUED_PROFILE04_AUTHORITY");

  await prisma.instrumentAuthority.update({
    where: { id: authority.id },
    data: { revokedAt: now },
  });

  assert.equal(await allowed(P04), false);
  assert.equal(await allowed(P03), true);

  await prisma.instrumentAuthority.update({
    where: { id: authority.id },
    data: { revokedAt: null },
  });

  pass("PUBLICATION_AUTHORITY_WITHDRAWAL");

  await prisma.instrumentNativePublication.update({
    where: { versionId: version.id },
    data: { digest: "b".repeat(64) },
  });

  assert.equal(await allowed(P04), false);

  await prisma.instrumentNativePublication.update({
    where: { versionId: version.id },
    data: { digest },
  });

  pass("PUBLICATION_DIGEST_MISMATCH_DENIED");

  await prisma.domainEvent.update({
    where: { id: decision.id },
    data: {
      payload: {
        ...approval,
        evidenceDigest: "c".repeat(64),
      },
    },
  });

  assert.equal(await allowed(P04), false);

  await prisma.domainEvent.update({
    where: { id: decision.id },
    data: { payload: approval },
  });

  pass("GOVERNING_DECISION_MISMATCH_DENIED");

  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: now },
  });

  assert.equal(await allowed(P04), false);
  assert.equal(await allowed(P03), true);

  pass("EDITION04_GRANT_WITHDRAWAL_ISOLATED");

  assert.equal(groups, 18);

  console.log("PASS_PROFILE_PERSISTENCE_GROUPS_18_OF_18");

  // Restore only the synthetic E04 grant after the
  // retained withdrawal assertion.
  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: null },
  });

  assert.equal(await allowed(P04), true);

  const adapters =
    createAttributedRecipientEntranceAdapters();

  const issue = (destination = P04) =>
    issueRecipientEntrance(adapters.issuance, {
      email: recipient.email,
      destination,
      now: new Date(),
    });

  const redeem = (credential: string) =>
    redeemRecipientEntrance(adapters.redemption, {
      credential,
      now: new Date(),
    });

  const challenge = (credential: string) =>
    prisma.recipientEntranceChallenge.findUniqueOrThrow({
      where: {
        credentialHash:
          hashRecipientEntranceCredential(credential),
      },
    });

  const read = (token: string, destination = P04) =>
    verifyAttributedRecipientSessionToken(
      token,
      destination,
    );

  // Preserve actual issuance throttling.
  // Never mutate immutable challenge timestamps.
  async function waitForAdmission() {
    const recent =
      await prisma.recipientEntranceChallenge.findFirst({
        where: { userId: recipient.id },
        orderBy: { issuedAt: "desc" },
        select: { issuedAt: true },
      });

    if (!recent) return;

    const delay = Math.max(
      0,
      recent.issuedAt.getTime() + 60_250 - Date.now(),
    );

    if (delay > 0) {
      console.log("WAITING_FOR_CANONICAL_ISSUANCE_INTERVAL");
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  assert.equal(
    await issueRecipientEntrance(adapters.issuance, {
      email: "unrecognized@example.test",
      destination: P04,
      now: new Date(),
    }),
    null,
  );

  pass("FINALITY_UNAUTHORIZED_ISSUANCE_DENIED");

  const first = await issue();
  assert.ok(first);

  const firstChallenge = await challenge(first.credential);

  assert.equal(
    firstChallenge.institutionalGrantId,
    g04.id,
  );

  assert.equal(
    firstChallenge.publicationAuthorityId,
    authority.id,
  );

  pass("FINALITY_EXACT_ATTRIBUTED_ISSUANCE");

  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: new Date() },
  });

  assert.ok(
    (await challenge(first.credential)).revokedAt,
  );

  assert.equal(await redeem(first.credential), null);

  pass("FINALITY_PRE_REDEMPTION_RETIREMENT");

  // Synthetic restoration is an adversarial test.
  // It is not an operational reauthorization procedure.
  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: null },
  });

  assert.equal(await redeem(first.credential), null);

  pass("FINALITY_RETIRED_CREDENTIAL_NO_RESURRECTION");

  await waitForAdmission();

  const second = await issue();
  assert.ok(second);

  assert.notEqual(second.credential, first.credential);

  const redeemed = await redeem(second.credential);
  assert.ok(redeemed);

  const token = await signRecipientSession(
    SIGNING_SECRET,
    redeemed,
  );

  assert.ok(await read(token));

  const persisted =
    await prisma.session.findUniqueOrThrow({
      where: { id: redeemed.sessionId },
      include: { recipientEntranceChallenge: true },
    });

  assert.equal(
    persisted.authenticationMethod,
    "RECIPIENT_EMAIL_LINK",
  );

  assert.equal(
    persisted.recipientEntranceChallenge?.institutionalGrantId,
    g04.id,
  );

  assert.equal(
    persisted.recipientEntranceChallenge?.publicationAuthorityId,
    authority.id,
  );

  assert.equal(
    persisted.recipientEntranceChallenge?.sessionId,
    redeemed.sessionId,
  );

  pass("FINALITY_FRESH_ENTRANCE_AND_EXACT_SESSION");

  assert.equal(await redeem(second.credential), null);
  pass("FINALITY_REPLAY_DENIED");

  assert.equal(await read(token, P03), null);
  pass("FINALITY_CROSS_EDITION_DENIED");

  await assert.rejects(
    jwtVerify(token, SIGNING_SECRET, {
      algorithms: ["HS256"],
    }),
  );

  pass("FINALITY_CONVENTIONAL_KEY_DENIED");

  await prisma.user.update({
    where: { id: recipient.id },
    data: { isAdmin: true },
  });

  assert.equal(await read(token), null);

  assert.equal(
    (await challenge(second.credential)).revokedAt,
    null,
  );

  await prisma.user.update({
    where: { id: recipient.id },
    data: { isAdmin: false },
  });

  assert.ok(await read(token));

  pass("FINALITY_TEMPORARY_AUDIENCE_RESTRICTION");

  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: new Date() },
  });

  assert.equal(await read(token), null);

  assert.ok(
    (await challenge(second.credential)).revokedAt,
  );

  assert.ok(
    (await prisma.session.findUniqueOrThrow({
      where: { id: redeemed.sessionId },
    })).invalidatedAt,
  );

  pass("FINALITY_GRANT_WITHDRAWAL_INVALIDATES_SESSION");

  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: null },
  });

  assert.equal(await read(token), null);

  pass("FINALITY_RETIRED_SESSION_NO_RESURRECTION");

  await waitForAdmission();

  const third = await issue();
  assert.ok(third);

  const thirdSession = await redeem(third.credential);
  assert.ok(thirdSession);

  const thirdToken = await signRecipientSession(
    SIGNING_SECRET,
    thirdSession,
  );

  assert.ok(await read(thirdToken));

  pass("FINALITY_FRESH_SESSION_AFTER_WITHDRAWAL");

  await prisma.instrumentAuthority.update({
    where: { id: authority.id },
    data: { revokedAt: new Date() },
  });

  assert.equal(await read(thirdToken), null);

  assert.ok(
    (await challenge(third.credential)).revokedAt,
  );

  assert.ok(
    (await prisma.session.findUniqueOrThrow({
      where: { id: thirdSession.sessionId },
    })).invalidatedAt,
  );

  assert.equal(await allowed(P03), true);

  pass("FINALITY_PUBLICATION_WITHDRAWAL_ISOLATED");

  await prisma.instrumentAuthority.update({
    where: { id: authority.id },
    data: { revokedAt: null },
  });

  assert.equal(await read(thirdToken), null);

  pass("FINALITY_PUBLICATION_RESTORATION_NO_RESURRECTION");

  await assert.rejects(
    prisma.recipientEntranceChallenge.update({
      where: {
        id: (await challenge(third.credential)).id,
      },
      data: { revokedAt: null },
    }),
  );

  pass("FINALITY_CHALLENGE_RETIREMENT_IMMUTABLE");

  await assert.rejects(
    prisma.session.update({
      where: { id: thirdSession.sessionId },
      data: { invalidatedAt: null },
    }),
  );

  pass("FINALITY_SESSION_INVALIDATION_IMMUTABLE");

  assert.equal(groups, 34);


  console.log("PASS_PROFILE_FINALITY_GROUPS_34_OF_34");

  // All identities and authorizations below are synthetic.
  // Each examination uses an independent recipient.

  let concurrencyGroups = 0;

  function concurrentPass(label: string) {
    concurrencyGroups++;
    console.log("PASS_CONCURRENCY_" + label);
  }

  async function independentGrant(
    label: string,
    destination: string,
  ) {
    const identity = await user(label);

    const resource =
      resolveProfileEntranceResource(destination);

    assert.ok(resource);

    const request =
      await prisma.institutionalAccessRequest.create({
        data: {
          ...resource,
          requesterName: "Synthetic concurrency recipient",
          requesterEmail: identity.email,
          institutionalAffiliation: "Synthetic institution",
          requesterCapacity: "Reviewer",
          purpose: "Disposable concurrency qualification",
          status: "APPROVED",
          decidedByUserId: issuer.id,
          decidedAt: new Date(),
        },
      });

    const access =
      await prisma.institutionalAccessGrant.create({
        data: {
          ...resource,
          requestId: request.id,
          recipientUserId: identity.id,
          recipientEmail: identity.email,
          issuedByUserId: issuer.id,
          issuedAt: new Date(),
          expiresAt: new Date(Date.now() + 3_600_000),
        },
      });

    return { identity, access, destination };
  }

  type Isolation =
    | "ReadCommitted"
    | "RepeatableRead"
    | "Serializable";

  function deferred() {
    let resolve!: () => void;

    const promise = new Promise<void>(done => {
      resolve = done;
    });

    return { promise, resolve };
  }

  function isConflict(error: unknown) {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2034"
    );
  }

  for (const boundary of [
    "GRANT",
    "PUBLICATION",
  ] as const) {

    for (const isolation of [
      "ReadCommitted",
      "RepeatableRead",
      "Serializable",
    ] as const satisfies readonly Isolation[]) {

      const destination =
        boundary === "GRANT" ? P03 : P04;

      const fixture = await independentGrant(
        `concurrency-${boundary}-${isolation}`.toLowerCase(),
        destination,
      );

      const snapshotReady = deferred();
      const continueWithdrawal = deferred();

      async function withdraw(
        tx: RecipientEntranceTransactionClient,
      ) {
        if (boundary === "GRANT") {
          await tx.institutionalAccessGrant.update({
            where: { id: fixture.access.id },
            data: { revokedAt: new Date() },
          });
        } else {
          await tx.instrumentAuthority.update({
            where: { id: authority.id },
            data: { revokedAt: new Date() },
          });
        }
      }

      const withdrawal = prisma.$transaction(
        async (tx: RecipientEntranceTransactionClient) => {

          const before =
            await tx.recipientEntranceChallenge.count({
              where: {
                userId: fixture.identity.id,
              },
            });

          assert.equal(before, 0);

          snapshotReady.resolve();

          await continueWithdrawal.promise;

          await withdraw(tx);
        },
        {
          isolationLevel: isolation,
          maxWait: 10000,
          timeout: 30000,
        },
      ).then(
        () => ({ committed: true as const }),
        (error: unknown) => ({
          committed: false as const,
          error,
        }),
      );

      let issued:
        Awaited<ReturnType<typeof issueRecipientEntrance>>
        = null;

      try {
        await Promise.race([
          snapshotReady.promise,
          withdrawal.then(() => {
            throw new Error(
              "WITHDRAWAL_ENDED_BEFORE_SNAPSHOT_BARRIER",
            );
          }),
        ]);

        issued = await issueRecipientEntrance(
          adapters.issuance,
          {
            email: fixture.identity.email,
            destination,
            now: new Date(),
          },
        );

        assert.ok(issued);

        const beforeWithdrawal =
          await challenge(issued.credential);

        assert.equal(
          beforeWithdrawal.revokedAt,
          null,
        );

      } finally {
        continueWithdrawal.resolve();
      }

      const result = await withdrawal;

      assert.ok(issued);

      if (!result.committed) {

        assert.ok(
          isConflict(result.error),
          "UNEXPECTED_WITHDRAWAL_FAILURE",
        );

        assert.notEqual(
          isolation,
          "ReadCommitted",
        );

        const retained =
          await challenge(issued.credential);

        assert.equal(retained.revokedAt, null);

        // Retry using a fresh database snapshot.
        await prisma.$transaction(
          withdraw,
          { isolationLevel: "ReadCommitted" },
        );
      }

      const retired =
        await challenge(issued.credential);

      assert.ok(retired.revokedAt);

      assert.ok(
        retired.revokedAt >= retired.issuedAt,
      );

      assert.equal(
        await redeem(issued.credential),
        null,
      );

      // Synthetic restoration must never resurrect
      // authentication retired by the withdrawal.

      if (boundary === "GRANT") {
        await prisma.institutionalAccessGrant.update({
          where: { id: fixture.access.id },
          data: { revokedAt: null },
        });
      } else {
        await prisma.instrumentAuthority.update({
          where: { id: authority.id },
          data: { revokedAt: null },
        });
      }

      assert.equal(
        await redeem(issued.credential),
        null,
      );

      concurrentPass(
        `${boundary}_${isolation.toUpperCase()}_FINALITY`,
      );
    }
  }

  assert.equal(concurrencyGroups, 6);


  console.log(
    "PASS_CONCURRENCY_SNAPSHOT_GROUPS_6_OF_6",
  );

  let transactionGroups = 0;

  function transactionPass(label: string) {
    transactionGroups++;
    console.log("PASS_TRANSACTION_" + label);
  }

  const operator = await user("finality-operator");

  const operatorRole = await prisma.role.create({
    data: {
      key: "ENTRANCE_FINALITY_OPERATOR",
      label: "Synthetic finality operator",
    },
  });

  const permission = await prisma.permission.upsert({
    where: {
      key: "INSTITUTIONAL_ACCESS_MANAGE",
    },
    update: {},
    create: {
      key: "INSTITUTIONAL_ACCESS_MANAGE",
      label: "Manage institutional access",
    },
  });

  await prisma.rolePermission.create({
    data: {
      roleId: operatorRole.id,
      permissionId: permission.id,
    },
  });

  const operatorAssignment =
    await prisma.userRole.create({
      data: {
        userId: operator.id,
        roleId: operatorRole.id,
        isActive: true,
      },
    });

  const actor: Principal = {
    userId: operator.id,
    email: operator.email,
    roles: [operatorRole.key],
    permissions: ["INSTITUTIONAL_ACCESS_MANAGE"],
  };

  const canonicalClient =
    prisma as unknown as PrismaClient;

  async function establish(
    label: string,
    destination: string,
  ) {
    const fixture =
      await independentGrant(label, destination);

    const issued = await issueRecipientEntrance(
      adapters.issuance,
      {
        email: fixture.identity.email,
        destination,
        now: new Date(),
      },
    );

    assert.ok(issued);

    const established =
      await redeem(issued.credential);

    assert.ok(established);

    const token = await signRecipientSession(
      SIGNING_SECRET,
      established,
    );

    assert.ok(await read(token, destination));

    return {
      ...fixture,
      issued,
      established,
      token,
    };
  }

  async function assertRetired(
    fixture: Awaited<ReturnType<typeof establish>>,
  ) {
    const retired =
      await challenge(fixture.issued.credential);

    assert.ok(retired.revokedAt);
    assert.ok(retired.revokedAt >= retired.issuedAt);

    const session = await prisma.session.findUniqueOrThrow({
      where: {
        id: fixture.established.sessionId,
      },
    });

    assert.ok(session.invalidatedAt);

    assert.equal(
      await read(fixture.token, fixture.destination),
      null,
    );
  }

  const grantTarget = await establish(
    "canonical-grant-target",
    P03,
  );

  const isolated = await establish(
    "canonical-isolated-recipient",
    P03,
  );

  async function withdrawGrant() {
    return revokeInstitutionalAccessWithClient({
      client: canonicalClient,
      actor,
      grantId: grantTarget.access.id,
      expectedScope: "PROFILE_VIEW",
      reason: "Synthetic finality qualification",
    });
  }

  await prisma.userRole.update({
    where: { id: operatorAssignment.id },
    data: { isActive: false },
  });

  await assert.rejects(
    withdrawGrant(),
    /MISSING_PERMISSION:INSTITUTIONAL_ACCESS_MANAGE/,
  );

  assert.ok(await read(grantTarget.token, P03));

  assert.equal(
    await prisma.institutionalAccessEvent.count({
      where: {
        grantId: grantTarget.access.id,
        type: "REVOKED",
      },
    }),
    0,
  );

  await prisma.userRole.update({
    where: { id: operatorAssignment.id },
    data: { isActive: true },
  });

  transactionPass("PERSISTED_OPERATOR_COMPETENCE");

  const revokedGrant = await withdrawGrant();

  assert.ok(revokedGrant.revokedAt);

  await assertRetired(grantTarget);

  const grantEvents =
    await prisma.institutionalAccessEvent.findMany({
      where: {
        grantId: grantTarget.access.id,
        type: "REVOKED",
      },
    });

  assert.equal(grantEvents.length, 1);

  assert.equal(
    grantEvents[0].actorUserId,
    actor.userId,
  );

  assert.equal(
    grantEvents[0].requestId,
    grantTarget.access.requestId,
  );

  assert.equal(
    grantEvents[0].occurredAt.getTime(),
    revokedGrant.revokedAt.getTime(),
  );

  transactionPass("CANONICAL_GRANT_WITHDRAWAL");

  await withdrawGrant();

  assert.equal(
    await prisma.institutionalAccessEvent.count({
      where: {
        grantId: grantTarget.access.id,
        type: "REVOKED",
      },
    }),
    1,
  );

  transactionPass("CANONICAL_GRANT_IDEMPOTENCE");

  assert.ok(await read(isolated.token, P03));

  transactionPass("UNRELATED_GRANT_SESSION_ISOLATION");

  const publicationTarget = await establish(
    "canonical-publication-target",
    P04,
  );

  const publicationEvents = () =>
    prisma.domainEvent.findMany({
      where: {
        streamType: "INSTITUTIONAL_INSTRUMENT",
        streamId: instrument.id,
        eventType: "INSTRUMENT_AUTHORITY_REVOKED",
        payload: {
          path: ["authorityId"],
          equals: authority.id,
        },
      },
    });

  const beforeEvents =
    (await publicationEvents()).length;

  const rollbackMarker =
    new Error("SYNTHETIC_WITHDRAWAL_ROLLBACK");

  await assert.rejects(
    prisma.$transaction(
      async (tx: RecipientEntranceTransactionClient) => {

        const result =
          await revokeInstrumentAuthorityWithClient({
            client: tx,
            authorityId: authority.id,
            revokedByUserId: issuer.id,
          });

        assert.equal(result.revoked, true);

        const pendingChallenge =
          await tx.recipientEntranceChallenge.findUniqueOrThrow({
            where: {
              credentialHash:
                hashRecipientEntranceCredential(
                  publicationTarget.issued.credential,
                ),
            },
          });

        assert.ok(pendingChallenge.revokedAt);

        const pendingSession =
          await tx.session.findUniqueOrThrow({
            where: {
              id: publicationTarget.established.sessionId,
            },
          });

        assert.ok(pendingSession.invalidatedAt);

        throw rollbackMarker;
      },
    ),
    /SYNTHETIC_WITHDRAWAL_ROLLBACK/,
  );

  const restoredAuthority =
    await prisma.instrumentAuthority.findUniqueOrThrow({
      where: { id: authority.id },
    });

  assert.equal(restoredAuthority.revokedAt, null);

  const restoredChallenge =
    await challenge(publicationTarget.issued.credential);

  assert.equal(restoredChallenge.revokedAt, null);

  const restoredSession =
    await prisma.session.findUniqueOrThrow({
      where: {
        id: publicationTarget.established.sessionId,
      },
    });

  assert.equal(restoredSession.invalidatedAt, null);

  assert.equal(
    (await publicationEvents()).length,
    beforeEvents,
  );

  assert.ok(await read(publicationTarget.token, P04));

  transactionPass("PUBLICATION_WITHDRAWAL_ATOMIC_ROLLBACK");

  const publicationWithdrawal =
    await prisma.$transaction(
      (tx: RecipientEntranceTransactionClient) =>
        revokeInstrumentAuthorityWithClient({
          client: tx,
          authorityId: authority.id,
          revokedByUserId: issuer.id,
        }),
    );

  assert.equal(publicationWithdrawal.revoked, true);

  await assertRetired(publicationTarget);

  const events = await publicationEvents();

  assert.equal(events.length, beforeEvents + 1);

  const event = events.find(
    (entry: { occurredAt: Date }) =>
      entry.occurredAt.getTime() ===
        publicationWithdrawal.revokedAt.getTime(),
  );

  assert.ok(event);

  assert.equal(
    (event.metadata as { actorUserId?: string })
      .actorUserId,
    issuer.id,
  );

  transactionPass("CANONICAL_PUBLICATION_WITHDRAWAL");

  const repeatedPublicationWithdrawal =
    await prisma.$transaction(
      (tx: RecipientEntranceTransactionClient) =>
        revokeInstrumentAuthorityWithClient({
          client: tx,
          authorityId: authority.id,
          revokedByUserId: issuer.id,
        }),
    );

  assert.equal(
    repeatedPublicationWithdrawal.revoked,
    false,
  );

  assert.equal(
    (await publicationEvents()).length,
    beforeEvents + 1,
  );

  transactionPass("CANONICAL_PUBLICATION_IDEMPOTENCE");

  assert.ok(await read(isolated.token, P03));

  transactionPass("PUBLICATION_WITHDRAWAL_EDITION_ISOLATION");

  assert.equal(transactionGroups, 8);


  console.log(
    "PASS_CANONICAL_TRANSACTION_GROUPS_8_OF_8",
  );

  let finalGroups = 0;

  function finalPass(label: string) {
    finalGroups++;
    console.log("PASS_FINAL_ADVERSARIAL_" + label);
  }

  async function pendingCredential(label: string) {
    const fixture = await independentGrant(label, P03);

    const issued = await issueRecipientEntrance(
      adapters.issuance,
      {
        email: fixture.identity.email,
        destination: P03,
        now: new Date(),
      },
    );

    assert.ok(issued);

    return { ...fixture, issued };
  }

  async function canonicalWithdrawal(grantId: string) {
    return revokeInstitutionalAccessWithClient({
      client: canonicalClient,
      actor,
      grantId,
      expectedScope: "PROFILE_VIEW",
      reason: "Synthetic adversarial qualification",
    });
  }

  // Concurrent redemption and withdrawal.

  const race = await pendingCredential(
    "final-redemption-race",
  );

  const raceResults = await Promise.allSettled([
    redeem(race.issued.credential),
    canonicalWithdrawal(race.access.id),
  ]);

  const redemptionResult = raceResults[0];
  const withdrawalResult = raceResults[1];

  assert.equal(withdrawalResult.status, "fulfilled");

  assert.equal(redemptionResult.status, "fulfilled");

  const retiredRace =
    await challenge(race.issued.credential);

  assert.ok(retiredRace.revokedAt);

  assert.equal(
    await redeem(race.issued.credential),
    null,
  );

  if (retiredRace.sessionId) {
    const session =
      await prisma.session.findUniqueOrThrow({
        where: { id: retiredRace.sessionId },
      });

    assert.ok(session.invalidatedAt);
  }

  if (
    redemptionResult.status === "fulfilled" &&
    redemptionResult.value
  ) {
    const token = await signRecipientSession(
      SIGNING_SECRET,
      redemptionResult.value,
    );

    assert.equal(await read(token, P03), null);
  }

  console.log(
    retiredRace.sessionId
      ? "PASS_RACE_REDEMPTION_RETIRED"
      : "PASS_RACE_REDEMPTION_DENIED",
  );

  finalPass("CONCURRENT_GRANT_WITHDRAWAL");

  // Canonical grant rollback under event-write failure.
  // A disposable database trigger injects the failure.
  // The application command itself remains unchanged.

  const rollbackTarget = await establish(
    "final-grant-rollback",
    P03,
  );

  await prisma.$executeRawUnsafe(`
    CREATE FUNCTION entrance_test_event_failure()
    RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW."type"::text = 'REVOKED' THEN
        RAISE EXCEPTION
          'SYNTHETIC_GRANT_EVENT_FAILURE';
      END IF;
      RETURN NEW;
    END;
    $$;
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER entrance_test_event_failure
    BEFORE INSERT ON "InstitutionalAccessEvent"
    FOR EACH ROW
    EXECUTE FUNCTION entrance_test_event_failure();
  `);

  try {
    await assert.rejects(
      canonicalWithdrawal(rollbackTarget.access.id),
      /SYNTHETIC_GRANT_EVENT_FAILURE/,
    );
  } finally {
    await prisma.$executeRawUnsafe(`
      DROP TRIGGER entrance_test_event_failure
      ON "InstitutionalAccessEvent";
    `);

    await prisma.$executeRawUnsafe(`
      DROP FUNCTION entrance_test_event_failure();
    `);
  }

  const retainedGrant =
    await prisma.institutionalAccessGrant.findUniqueOrThrow({
      where: { id: rollbackTarget.access.id },
    });

  assert.equal(retainedGrant.revokedAt, null);

  const retainedChallenge =
    await challenge(rollbackTarget.issued.credential);

  assert.equal(retainedChallenge.revokedAt, null);

  const retainedSession =
    await prisma.session.findUniqueOrThrow({
      where: {
        id: rollbackTarget.established.sessionId,
      },
    });

  assert.equal(retainedSession.invalidatedAt, null);

  assert.equal(
    await prisma.institutionalAccessEvent.count({
      where: {
        grantId: rollbackTarget.access.id,
        type: "REVOKED",
      },
    }),
    0,
  );

  assert.ok(await read(rollbackTarget.token, P03));

  finalPass("CANONICAL_GRANT_ATOMIC_ROLLBACK");

  await canonicalWithdrawal(rollbackTarget.access.id);

  await assertRetired(rollbackTarget);

  finalPass("GRANT_WITHDRAWAL_AFTER_ROLLBACK");

  // Short-lived synthetic credential for expiry contention.
  // No existing credential timestamp is mutated.


  function reportExpiryFailure(error: unknown) {
    const allowedCodes = new Set([
      "P0001", "P2002", "P2003", "P2004",
      "P2010", "P2028", "P2034",
      "40001", "40P01", "23503", "23514",
    ]);

    const allowedMarkers = [
      "RECIPIENT_ISSUANCE_TIME_DENIED",
      "RECIPIENT_ISSUANCE_EXPIRED",
      "RECIPIENT_GRANT_BINDING_DENIED",
      "RECIPIENT_GRANT_FENCE_DENIED",
      "RECIPIENT_ATTRIBUTION_REQUIRED",
      "RECIPIENT_ATTRIBUTION_SCOPE_DENIED",
      "RECIPIENT_PROFILE_BINDING_DENIED",
      "RECIPIENT_CONSUMPTION_TIME_DENIED",
      "RECIPIENT_CONSUMPTION_EXPIRED",
      "RECIPIENT_SESSION_CONSUMPTION_DENIED",
      "RECIPIENT_SESSION_BINDING_DENIED",
      "REDEMPTION_LOCK_CONTENTION_NOT_OBSERVED",
      "LOCK_HOLDER_ENDED_EARLY",
      "ERR_MODULE_NOT_FOUND",
      "MODULE_NOT_FOUND",
      "ERR_ASSERTION",
    ];

    const candidate = error as {
      code?: unknown;
      message?: unknown;
      meta?: {
        code?: unknown;
        message?: unknown;
      };
    };

    const codes = [
      candidate?.code,
      candidate?.meta?.code,
    ];

    for (const code of codes) {
      if (
        typeof code === "string" &&
        allowedCodes.has(code)
      ) {
        console.log("DIAGNOSTIC_ERROR_CODE=" + code);
      }
    }

    const message = [
      candidate?.message,
      candidate?.meta?.message,
      candidate?.code,
    ].filter(
      value => typeof value === "string",
    ).join(" ");

    let recognized = false;

    for (const marker of allowedMarkers) {
      if (message.includes(marker)) {
        console.log("DIAGNOSTIC_FAILURE=" + marker);
        recognized = true;
      }
    }

    if (error instanceof TypeError) {
      console.log("DIAGNOSTIC_ERROR_CLASS=TYPE_ERROR");
    }

    if (!recognized) {
      console.log("DIAGNOSTIC_FAILURE=UNCLASSIFIED");
    }
  }

  try {
  const expiryFixture = await independentGrant(
    "final-expiry-contention",
    P03,
  );
  console.log("PASS_DIAGNOSTIC_EXPIRY_GRANT_CREATED");


  const {
    generateRecipientEntranceCredential,
    RECIPIENT_ENTRANCE_POLICY,
  } = expiryCredentialModuleStatic;

  console.log("PASS_DIAGNOSTIC_CREDENTIAL_MODULE_LOADED");

  const expiryCredential =
    generateRecipientEntranceCredential();

  const expiryIssuedAt = new Date();

  const expiryAt = new Date(
    expiryIssuedAt.getTime() + 8000,
  );

  console.log("PASS_DIAGNOSTIC_CREDENTIAL_GENERATED");

  const expiryChallenge =
    await prisma.recipientEntranceChallenge.create({
      data: {
        credentialHash:
          hashRecipientEntranceCredential(expiryCredential),
        policy: RECIPIENT_ENTRANCE_POLICY,
        userId: expiryFixture.identity.id,
        recipientEmail: expiryFixture.identity.email,
        destination: P03,
        institutionalGrantId: expiryFixture.access.id,
        publicationAuthorityId: null,
        issuedAt: expiryIssuedAt,
        expiresAt: expiryAt,
      },
    });

  console.log("PASS_DIAGNOSTIC_CHALLENGE_INSERTED");

  let announceLock!: () => void;
  let releaseLock!: () => void;

  const locked = new Promise<void>(
    resolve => { announceLock = resolve; },
  );

  const release = new Promise<void>(
    resolve => { releaseLock = resolve; },
  );

  const holder = prisma.$transaction(
    async (tx: RecipientEntranceTransactionClient) => {
      await tx.$queryRaw`
        SELECT id
        FROM "InstitutionalAccessGrant"
        WHERE id = ${expiryFixture.access.id}
        FOR NO KEY UPDATE
      `;

      console.log("PASS_DIAGNOSTIC_AUTHORIZATION_LOCK_ACQUIRED");

      announceLock();

      await release;
    },
    { timeout: 30000, maxWait: 10000 },
  );

  await Promise.race([
    locked,
    holder.then(() => {
      throw new Error("LOCK_HOLDER_ENDED_EARLY");
    }),
  ]);

  assert.ok(Date.now() < expiryAt.getTime());

  console.log("PASS_DIAGNOSTIC_REDEMPTION_STARTED");

  const expiryRedemption = redeem(expiryCredential);

  // Attach rejection handling immediately.
  const expiryOutcome = expiryRedemption.then(
    value => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );

  try {
    let observed = false;

    while (Date.now() < expiryAt.getTime()) {
      const rows = await prisma.$queryRawUnsafe(`
        SELECT count(*)::int AS count
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND pid <> pg_backend_pid()
          AND wait_event_type = 'Lock'
          AND query LIKE '%InstitutionalAccessGrant%'
      `) as Array<{ count: number }>;

      if (rows[0].count > 0) {
        observed = true;
        break;
      }

      await new Promise(
        resolve => setTimeout(resolve, 50),
      );
    }

    assert.equal(
      observed,
      true,
      "REDEMPTION_LOCK_CONTENTION_NOT_OBSERVED",
    );

    console.log("PASS_ACTUAL_AUTHORIZATION_LOCK_WAIT");

    await new Promise(resolve =>
      setTimeout(
        resolve,
        Math.max(0, expiryAt.getTime() - Date.now()) + 250,
      ),
    );
  } finally {
    releaseLock();
    await holder;
  }

  console.log("PASS_DIAGNOSTIC_AUTHORIZATION_LOCK_RELEASED");

  const outcome = await expiryOutcome;

  if (!outcome.ok) {
    reportExpiryFailure(outcome.error);
  }

  assert.equal(outcome.ok, true);

  if (outcome.ok) {
    assert.equal(outcome.value, null);
  }

  const expired =
    await prisma.recipientEntranceChallenge.findUniqueOrThrow({
      where: { id: expiryChallenge.id },
    });

  assert.equal(expired.consumedAt, null);
  assert.equal(expired.sessionId, null);

  assert.equal(
    await prisma.session.count({
      where: {
        userId: expiryFixture.identity.id,
        authenticationMethod: "RECIPIENT_EMAIL_LINK",
      },
    }),
    0,
  );

  finalPass("EXPIRY_DURING_AUTHORIZATION_LOCK_WAIT");
  } catch (error: unknown) {
    reportExpiryFailure(error);
    throw error;
  }


  assert.ok(await read(isolated.token, P03));

  finalPass("INDEPENDENT_SESSION_PRESERVED");

  assert.equal(finalGroups, 5);

  console.log(
    "PASS_FINAL_ADVERSARIAL_GROUPS_5_OF_5",
  );
}

main()
  .catch(() => {
    console.error("PROFILE_PERSISTENCE_QUALIFICATION_FAILED");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
