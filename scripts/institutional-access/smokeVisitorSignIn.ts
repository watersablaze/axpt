import assert from "node:assert/strict";
import { resolveInstitutionalVisitorSignInWithClient } from "../../src/domains/institutional-access/resolveInstitutionalVisitorSignInWithClient";

async function main() {
  let candidateCalls = 0;
  let grantAllowed = false;
  const client = {
    institutionalAccessGrant: {
      findMany: async () => {
        candidateCalls++;
        return [{
          scope: "LOI_INTAKE_ACCESS",
          resourceReference: "french-ward:commercial-intake:v1",
          resourceVersion: 1,
        }];
      },
      findFirst: async ({ where }: any) => {
        assert.equal(where.recipientUserId, "visitor-1");
        assert.equal(where.recipientEmail, "visitor@example.com");
        assert.equal(where.request.status, "APPROVED");
        assert.equal(where.revokedAt, null);
        assert.equal(where.scope, "LOI_INTAKE_ACCESS");
        assert.equal(where.resourceVersion, 1);
        assert.ok(where.expiresAt.gt instanceof Date);
        return grantAllowed ? { id: "grant-1" } : null;
      },
    },
  } as never;

  const base = {
    client,
    userId: "visitor-1",
    email: " Visitor@Example.com ",
    roles: [],
    permissions: [],
    representativeProgramParticipants: [],
  };

  assert.equal((await resolveInstitutionalVisitorSignInWithClient(base)).eligible, false);
  grantAllowed = true;

  const visitor = await resolveInstitutionalVisitorSignInWithClient(base);
  assert.equal(visitor.eligible, true);
  assert.equal(visitor.audience, "INSTITUTIONAL_VISITOR");

  const callsBeforePriorityChecks = candidateCalls;
  const admin = await resolveInstitutionalVisitorSignInWithClient({
    ...base, roles: ["ADMIN_PLATFORM"],
  });
  assert.equal(admin.audience, "ADMIN");

  const representative = await resolveInstitutionalVisitorSignInWithClient({
    ...base,
    representativeProgramParticipants: [{ standing: "PROVISIONAL" }],
  });
  assert.equal(representative.audience, "REPRESENTATIVE");
  assert.equal(candidateCalls, callsBeforePriorityChecks);

  grantAllowed = false;
  assert.equal((await resolveInstitutionalVisitorSignInWithClient(base)).eligible, false);

  // A Room-only candidate has no conventional publication grants.
  const now = new Date("2026-12-11T03:00:00.000Z");
  let catalogAvailable = true;
  let exactRoomAllowed = true;
  let roomQueries = 0;

  const roomClient = {
    institutionalAccessGrant: {
      findMany: async () => [],
      findFirst: async () => {
        throw new Error("Unexpected generic publication lookup");
      },
    },
    $queryRaw: async (
      strings: TemplateStringsArray,
      ...values: unknown[]
    ) => {
      const sql = strings.join("?");

      if (sql.includes("to_regclass")) {
        return [{ available: catalogAvailable }];
      }

      roomQueries++;

      for (const required of [
        "m.state = 'OPEN'",
        'm."receptionVersionId" IS NOT NULL',
        "g.scope::text = 'STUDIO_ROOM_VIEW'",
        'g."resourceVersion" = 1',
        'g."recipientUserId" = ?',
        'g."recipientEmail" = ?',
        'u.email = ?',
        'g."issuedAt" <= ?',
        'g."expiresAt" > ?',
        'g."revokedAt" IS NULL',
        "r.status = 'APPROVED'",
        "r.scope = g.scope",
        'r."resourceReference" =',
        'r."resourceVersion" =',
        'r."requesterEmail" = ?',
        "'studio-room:' || m.",
      ]) {
        assert.ok(
          sql.includes(required),
          "Missing Room predicate: " + required,
        );
      }

      assert.deepEqual(values, [
        "visitor-1",
        "visitor@example.com",
        "visitor@example.com",
        now,
        now,
        "visitor@example.com",
      ]);

      return [{ allowed: exactRoomAllowed }];
    },
  } as never;

  const roomBase = {
    ...base,
    client: roomClient,
    now,
  };

  const roomOnly =
    await resolveInstitutionalVisitorSignInWithClient(roomBase);

  assert.equal(roomOnly.eligible, true);
  assert.equal(roomOnly.audience, "INSTITUTIONAL_VISITOR");
  console.log("PASS: independent Room-only authentication");

  exactRoomAllowed = false;

  assert.equal(
    (await resolveInstitutionalVisitorSignInWithClient(
      roomBase,
    )).eligible,
    false,
  );

  console.log("PASS: denial when exact Room match is lost");

  catalogAvailable = false;
  const queriesBeforeAbsentCatalog = roomQueries;

  assert.equal(
    (await resolveInstitutionalVisitorSignInWithClient(
      roomBase,
    )).eligible,
    false,
  );

  assert.equal(roomQueries, queriesBeforeAbsentCatalog);

  console.log("PASS: absent Room persistence safely denied");

  catalogAvailable = true;
  exactRoomAllowed = true;

  const queriesBeforeAdmin = roomQueries;

  const roomAdmin =
    await resolveInstitutionalVisitorSignInWithClient({
      ...roomBase,
      roles: ["ADMIN_PLATFORM"],
    });

  assert.equal(roomAdmin.audience, "ADMIN");
  assert.equal(roomQueries, queriesBeforeAdmin);

  console.log("PASS: existing authority priority preserved");

  console.log("PASS: visitor grant eligibility, denial after grant loss, and existing audience priority.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
