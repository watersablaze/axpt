import assert from "node:assert/strict";

import {
  permitsConventionalSession,
  resolveRecipientSessionBinding,
  type RecipientSessionEvidence,
} from "../../src/domains/auth/recipientEntrance/sessionPolicy";

import {
  RECIPIENT_ENTRANCE_POLICY,
} from "../../src/domains/auth/recipientEntrance/credential";

const now = new Date("2026-12-22T00:00:00Z");

const input = {
  userId: "synthetic-user",
  email: "recipient@example.test",
  destination: "/chambers/komaas",
  now,
};

const session: RecipientSessionEvidence = {
  id: "synthetic-session",
  userId: input.userId,
  authenticationMethod: "RECIPIENT_EMAIL_LINK",
  status: "active",
  expiresAt: new Date(now.getTime() + 60_000),
  endedAt: null,
  invalidatedAt: null,
  recipientEntranceChallenge: {
    policy: RECIPIENT_ENTRANCE_POLICY,
    userId: input.userId,
    recipientEmail: input.email,
    destination: input.destination,
    consumedAt: now,
    revokedAt: null,
    sessionId: "synthetic-session",
  },
};

assert.equal(permitsConventionalSession("LEGACY"), true);
assert.equal(permitsConventionalSession("INSTITUTIONAL_PIN"), true);
assert.equal(permitsConventionalSession("RECIPIENT_EMAIL_LINK"), false);
assert.equal(permitsConventionalSession(undefined), false);
assert.equal(permitsConventionalSession("UNKNOWN"), false);

console.log("PASS_CONVENTIONAL_SESSION_ISOLATION");

assert.ok(resolveRecipientSessionBinding(session, input));

console.log("PASS_EXACT_RECIPIENT_BINDING");

for (const destination of [
  "/admin/control-center",
  "/representative",
  "/french-ward/profile",
  "/studio-room/OTHER-001",
]) {
  assert.equal(
    resolveRecipientSessionBinding(session, {
      ...input,
      destination,
    }),
    null,
  );
}

console.log("PASS_CROSS_DESTINATION_DENIAL");

assert.equal(
  resolveRecipientSessionBinding(session, {
    ...input,
    userId: "unrelated-user",
  }),
  null,
);

assert.equal(
  resolveRecipientSessionBinding(session, {
    ...input,
    email: "other@example.test",
  }),
  null,
);

console.log("PASS_RECIPIENT_IDENTITY_ISOLATION");

for (const patch of [
  { status: "invalidated" },
  { endedAt: now },
  { invalidatedAt: now },
  { expiresAt: now },
  { authenticationMethod: "LEGACY" },
  { recipientEntranceChallenge: null },
]) {
  assert.equal(
    resolveRecipientSessionBinding(
      { ...session, ...patch },
      input,
    ),
    null,
  );
}

console.log("PASS_SESSION_FINALITY_DENIAL");

const challenge = session.recipientEntranceChallenge!;

for (const patch of [
  { consumedAt: null },
  { revokedAt: now },
  { sessionId: "other-session" },
  { userId: "other-user" },
  { policy: "UNKNOWN" },
]) {
  assert.equal(
    resolveRecipientSessionBinding({
      ...session,
      recipientEntranceChallenge: {
        ...challenge,
        ...patch,
      },
    }, input),
    null,
  );
}

console.log("PASS_CHALLENGE_BINDING_DENIAL");
