import assert from "node:assert/strict";

import {
  permitsRestrictedProfileAudience,
  resolveProfileEntranceResource,
  createProfileRecipientAuthority,
} from "../../src/domains/auth/recipientEntrance/profileAuthority";

const visitor = {
  isAdmin: false,
  roles: [] as string[],
  permissions: [] as string[],
  representativeProgramParticipants:
    [] as Array<{ standing: string }>,
};

async function main() {
  assert.equal(
    permitsRestrictedProfileAudience(visitor),
    true,
  );
  console.log("PASS_UNPRIVILEGED_VISITOR");

  assert.equal(
    permitsRestrictedProfileAudience({
      ...visitor,
      isAdmin: true,
    }),
    false,
  );
  console.log("PASS_LEGACY_ADMIN_EXCLUSION");

  for (const role of [
    "ADMIN",
    "ADMIN_PLATFORM",
    "FRENCH_WARD_INSTITUTIONAL_ADMIN",
    "UNRECOGNIZED_ACTIVE_ROLE",
  ]) {
    assert.equal(
      permitsRestrictedProfileAudience({
        ...visitor,
        roles: [role],
      }),
      false,
    );
  }
  console.log("PASS_ACTIVE_ROLE_EXCLUSION");

  assert.equal(
    permitsRestrictedProfileAudience({
      ...visitor,
      permissions: ["admin.access"],
    }),
    false,
  );
  console.log("PASS_PERMISSION_EXCLUSION");

  assert.equal(
    permitsRestrictedProfileAudience({
      ...visitor,
      frenchWardGoverningStanding: {
        status: "ACTIVE",
        endedAt: null,
      },
    }),
    false,
  );
  console.log("PASS_GOVERNING_AUDIENCE_EXCLUSION");

  assert.equal(
    permitsRestrictedProfileAudience({
      ...visitor,
      frenchWardInstitutionalParticipant: {
        status: "ACTIVE",
        endedAt: null,
      },
    }),
    false,
  );
  console.log("PASS_INSTITUTIONAL_AUDIENCE_EXCLUSION");

  for (const standing of [
    "PROVISIONAL",
    "ACTIVE",
    "RESTRICTED",
    "SUSPENDED",
  ]) {
    assert.equal(
      permitsRestrictedProfileAudience({
        ...visitor,
        representativeProgramParticipants: [
          { standing },
        ],
      }),
      false,
    );
  }
  console.log("PASS_REPRESENTATIVE_AUDIENCE_EXCLUSION");

  const profile = resolveProfileEntranceResource(
    "/french-ward/profile",
  );

  assert.ok(profile);
  assert.equal(profile.scope, "PROFILE_VIEW");
  assert.ok(profile.resourceReference);
  assert.ok(profile.resourceVersion > 0);

  console.log("PASS_CANONICAL_PROFILE_RESOURCE");

  assert.deepEqual(
    resolveProfileEntranceResource(
      "/french-ward/profile/edition-04",
    ),
    {
      scope: "PROFILE_VIEW",
      resourceReference: "FW-PROFILE-2026-001",
      resourceVersion: 4,
    },
  );
  console.log("PASS_EXACT_EDITION04_RESOURCE");

  for (const destination of [
    "/admin",
    "/chambers/komaas",
    "/french-ward/transaction-intake",
    "/french-ward/profile/edition-05",
    "/french-ward/profile/",
    "/french-ward/profile?edition=4",
    "/french-ward/profile/edition-04?studioRoom=TEST",
  ]) {
    assert.equal(
      resolveProfileEntranceResource(destination),
      null,
    );
  }
  console.log("PASS_DESTINATION_CONFINEMENT");

  let publicationCalls = 0;

  const authority = createProfileRecipientAuthority(
    async () => {
      publicationCalls++;
      return true;
    },
  );

  const inaccessibleClient = new Proxy({}, {
    get() {
      throw new Error("UNEXPECTED_CLIENT_ACCESS");
    },
  }) as Parameters<typeof authority>[0];

  const input = {
    userId: "synthetic-recipient",
    email: "recipient@example.test",
    destination: "/admin",
    now: new Date(),
  };

  assert.equal(
    await authority(inaccessibleClient, input),
    false,
  );

  assert.equal(
    await authority(inaccessibleClient, {
      ...input,
      destination: "/french-ward/profile",
      email: "RECIPIENT@example.test",
    }),
    false,
  );

  assert.equal(
    await authority(inaccessibleClient, {
      ...input,
      destination: "/french-ward/profile",
      now: new Date(NaN),
    }),
    false,
  );

  assert.equal(publicationCalls, 0);
  console.log("PASS_INVALID_INPUT_FAIL_CLOSED");

  assert.equal(
    await authority(inaccessibleClient, {
      ...input,
      destination: "/french-ward/profile/edition-04",
    }),
    false,
  );

  assert.equal(publicationCalls, 0);
  console.log("PASS_AUTHORITY_FAILURE_FAIL_CLOSED");

  console.log(
    "PASS_PROFILE_AUTHORITY_REGRESSION_GROUPS_12_OF_12",
  );
}

main().catch(() => {
  console.error("PROFILE_AUTHORITY_REGRESSION_FAILED");
  process.exitCode = 1;
});
