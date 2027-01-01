import {
  issueRecipientEntrance,
  redeemRecipientEntrance,
} from "../../src/domains/auth/recipientEntrance/authentication";

import {
  createRecipientEntranceAdapters,
} from "../../src/domains/auth/recipientEntrance/transactionalAdapter";

import {
  signRecipientSession,
} from "../../src/domains/auth/recipientEntrance/sessionSigning";

import {
  verifyRecipientSessionToken,
} from "../../src/domains/auth/recipientEntrance/recipientSessionReader";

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

  const adapters = createRecipientEntranceAdapters(
    resolveProfileRecipientAuthority,
  );

  const recipientIdentity = await prisma.user.findUniqueOrThrow({
    where: { id: g04.recipientUserId },
    select: { id: true, email: true },
  });

  const issue = (email: string, destination: string) =>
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

  assert.equal(
    await issue("unrecognized-lifecycle@example.test", P04),
    null,
  );

  pass("LIFECYCLE_UNAUTHORIZED_ISSUANCE_DENIED");

  const issued = await issue(recipientIdentity.email, P04);

  assert.ok(issued);

  pass("LIFECYCLE_AUTHORIZED_ISSUANCE");

  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: new Date() },
  });

  assert.equal(await redeem(issued.credential), null);

  pass("LIFECYCLE_PRE_REDEMPTION_WITHDRAWAL_DENIED");

  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: null },
  });

  const redeemed = await redeem(issued.credential);

  assert.ok(redeemed);
  assert.equal(redeemed.userId, recipientIdentity.id);
  assert.equal(redeemed.destination, P04);

  const persisted = await prisma.session.findUniqueOrThrow({
    where: { id: redeemed.sessionId },
    include: { recipientEntranceChallenge: true },
  });

  assert.equal(
    persisted.authenticationMethod,
    "RECIPIENT_EMAIL_LINK",
  );

  assert.equal(
    persisted.recipientEntranceChallenge?.destination,
    P04,
  );

  assert.equal(
    persisted.recipientEntranceChallenge?.sessionId,
    redeemed.sessionId,
  );

  assert.ok(
    persisted.recipientEntranceChallenge?.consumedAt,
  );

  pass("LIFECYCLE_PERSISTED_REDEMPTION");

  assert.equal(await redeem(issued.credential), null);

  pass("LIFECYCLE_REPLAY_DENIED");

  const token = await signRecipientSession(
    SIGNING_SECRET,
    redeemed,
  );

  const read = (destination: string) =>
    verifyRecipientSessionToken(
      token,
      destination,
      resolveProfileRecipientAuthority,
    );

  const binding = await read(P04);

  assert.deepEqual(binding, {
    sessionId: redeemed.sessionId,
    userId: recipientIdentity.id,
    email: recipientIdentity.email,
    destination: P04,
  });

  pass("LIFECYCLE_ACTUAL_SIGNED_SESSION_VERIFIED");

  assert.equal(await read(P03), null);

  pass("LIFECYCLE_CROSS_EDITION_DENIED");

  await assert.rejects(
    jwtVerify(token, SIGNING_SECRET, {
      algorithms: ["HS256"],
    }),
  );

  pass("LIFECYCLE_CONVENTIONAL_KEY_DENIED");

  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: new Date() },
  });

  assert.equal(await read(P04), null);

  await prisma.institutionalAccessGrant.update({
    where: { id: g04.id },
    data: { revokedAt: null },
  });

  assert.ok(await read(P04));

  pass("LIFECYCLE_POST_AUTHENTICATION_WITHDRAWAL_DENIED");

  await prisma.instrumentAuthority.update({
    where: { id: authority.id },
    data: { revokedAt: new Date() },
  });

  assert.equal(await read(P04), null);

  await prisma.instrumentAuthority.update({
    where: { id: authority.id },
    data: { revokedAt: null },
  });

  assert.ok(await read(P04));

  pass("LIFECYCLE_PUBLICATION_WITHDRAWAL_DENIED");

  await prisma.user.update({
    where: { id: recipientIdentity.id },
    data: { isAdmin: true },
  });

  assert.equal(await read(P04), null);

  await prisma.user.update({
    where: { id: recipientIdentity.id },
    data: { isAdmin: false },
  });

  assert.ok(await read(P04));

  pass("LIFECYCLE_ELEVATED_AUDIENCE_DENIED");

  await prisma.session.update({
    where: { id: redeemed.sessionId },
    data: { invalidatedAt: new Date() },
  });

  assert.equal(await read(P04), null);

  pass("LIFECYCLE_PERSISTED_INVALIDATION_DENIED");

  assert.equal(groups, 30);

  console.log("PASS_PROFILE_LIFECYCLE_GROUPS_30_OF_30");
}

main()
  .catch(() => {
    console.error("PROFILE_PERSISTENCE_QUALIFICATION_FAILED");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
