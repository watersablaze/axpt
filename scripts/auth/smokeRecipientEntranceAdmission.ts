import assert from "node:assert/strict";

import {
  buildAdmissionCounters,
  counterAllowsAdmission,
  hashAdmissionSubject,
  RECIPIENT_ADMISSION_WINDOW_MS,
  RECIPIENT_ADMISSION_RETENTION_MS,
} from "../../src/domains/auth/recipientEntrance/admissionPolicy";

const secret = Buffer.alloc(32, 17);

const input = {
  email: "recipient@example.test",
  requestOrigin: "synthetic-network",
  now: new Date("2026-12-22T10:07:00.000Z"),
};

const counters = buildAdmissionCounters(
  secret,
  input,
);

assert.ok(counters);
assert.equal(counters.length, 2);

assert.equal(counters[0].scope, "NETWORK");
assert.equal(counters[1].scope, "EMAIL");

console.log("PASS_NETWORK_FIRST_ACCOUNTING");

assert.equal(counters[0].limit, 20);
assert.equal(counters[1].limit, 3);

console.log("PASS_ADMISSION_LIMIT_POLICY");

for (const counter of counters) {
  assert.match(counter.subjectHash, /^[a-f0-9]{64}$/);
}

assert.ok(
  !JSON.stringify(counters).includes(input.email),
);

assert.ok(
  !JSON.stringify(counters).includes(input.requestOrigin),
);

console.log("PASS_HASH_ONLY_SUBJECT_CONTRACT");

assert.notEqual(
  hashAdmissionSubject(secret, "EMAIL", "same"),
  hashAdmissionSubject(secret, "NETWORK", "same"),
);

assert.notEqual(
  hashAdmissionSubject(secret, "EMAIL", "same"),
  hashAdmissionSubject(
    Buffer.alloc(32, 18),
    "EMAIL",
    "same",
  ),
);

console.log("PASS_ADMISSION_KEY_DOMAIN_SEPARATION");

const normalized = buildAdmissionCounters(
  secret,
  {
    ...input,
    email: " RECIPIENT@EXAMPLE.TEST ",
  },
);

assert.ok(normalized);

assert.equal(
  normalized[1].subjectHash,
  counters[1].subjectHash,
);

console.log("PASS_NORMALIZED_EMAIL_ACCOUNTING");

assert.equal(
  counters[0].windowStartedAt.toISOString(),
  "2026-12-22T10:00:00.000Z",
);

assert.equal(
  counters[0].expiresAt.getTime() -
    counters[0].windowStartedAt.getTime(),
  RECIPIENT_ADMISSION_WINDOW_MS +
    RECIPIENT_ADMISSION_RETENTION_MS,
);

const nextWindow = buildAdmissionCounters(
  secret,
  {
    ...input,
    now: new Date("2026-12-22T10:15:00.000Z"),
  },
);

assert.ok(nextWindow);

assert.equal(
  nextWindow[0].windowStartedAt.toISOString(),
  "2026-12-22T10:15:00.000Z",
);

console.log("PASS_WINDOW_AND_RETENTION_BOUNDARIES");

assert.equal(counterAllowsAdmission(1, 3), true);
assert.equal(counterAllowsAdmission(3, 3), true);
assert.equal(counterAllowsAdmission(4, 3), false);
assert.equal(counterAllowsAdmission(20, 20), true);
assert.equal(counterAllowsAdmission(21, 20), false);
assert.equal(counterAllowsAdmission(0, 3), false);
assert.equal(counterAllowsAdmission(NaN, 3), false);
assert.equal(counterAllowsAdmission(1.5, 3), false);

console.log("PASS_COUNTER_ADMISSION_BOUNDARIES");

assert.equal(
  buildAdmissionCounters(secret, {
    ...input,
    requestOrigin: "",
  }),
  null,
);

assert.equal(
  buildAdmissionCounters(secret, {
    ...input,
    now: new Date(NaN),
  }),
  null,
);

assert.throws(() =>
  buildAdmissionCounters(
    Buffer.alloc(8),
    input,
  ),
);

console.log("PASS_INVALID_ADMISSION_CONTEXT_DENIAL");

const invalidEmail = buildAdmissionCounters(
  secret,
  { ...input, email: "" },
);

assert.ok(invalidEmail);
assert.equal(invalidEmail.length, 2);

console.log("PASS_INVALID_EMAIL_ACCOUNTING");

console.log("PASS_ADMISSION_REGRESSION_GROUPS_9_OF_9");
