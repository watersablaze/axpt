import assert from "node:assert/strict";

import {
  generateRecipientEntranceCredential,
  isRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  RECIPIENT_CONFIRMATION_PATH,
  RECIPIENT_CONFIRMATION_ENDPOINT,
  RECIPIENT_CONFIRMATION_BODY_LIMIT,
  RECIPIENT_CONFIRMATION_FAILURE,
  isConfirmationCredential,
  extractConfirmationCredential,
  parseConfirmationBody,
  permitsConfirmationMediaType,
  transitionConfirmation,
} from "../../src/domains/auth/recipientEntrance/confirmationPolicy";

const credential =
  generateRecipientEntranceCredential();

assert.equal(
  RECIPIENT_CONFIRMATION_PATH,
  "/entrance/confirm",
);

assert.equal(
  RECIPIENT_CONFIRMATION_ENDPOINT,
  "/api/auth/entrance/confirm",
);

assert.equal(
  RECIPIENT_CONFIRMATION_BODY_LIMIT,
  256,
);

console.log("PASS_CONFIRMATION_ROUTE_CONTRACT");

for (let i = 0; i < 256; i++) {
  const generated =
    generateRecipientEntranceCredential();

  assert.equal(
    isConfirmationCredential(generated),
    true,
  );

  assert.equal(
    isRecipientEntranceCredential(generated),
    true,
  );
}

const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ" +
  "abcdefghijklmnopqrstuvwxyz" +
  "0123456789-_";

for (const suffix of alphabet) {
  const candidate =
    "A".repeat(42) + suffix;

  assert.equal(
    isConfirmationCredential(candidate),
    isRecipientEntranceCredential(candidate),
  );
}

console.log("PASS_CANONICAL_CREDENTIAL_PARITY");

assert.equal(
  extractConfirmationCredential(
    "#" + credential,
  ),
  credential,
);

console.log("PASS_EXACT_FRAGMENT_EXTRACTION");

for (const malformed of [
  "",
  "#",
  credential,
  "##" + credential,
  "#credential=" + credential,
  "#" + credential + "=",
  "#" + credential + "&extra=true",
  "#" + credential + "?destination=/admin",
  "#" + credential + "\n",
  "#%41" + credential.slice(1),
  null,
  undefined,
  42,
]) {
  assert.equal(
    extractConfirmationCredential(malformed),
    null,
  );
}

console.log("PASS_MALFORMED_FRAGMENT_DENIAL");

assert.deepEqual(
  parseConfirmationBody({ credential }),
  { credential },
);

console.log("PASS_EXACT_CONFIRMATION_BODY");

for (const invalid of [
  null,
  [],
  {},
  credential,
  { credential: null },
  { credential: credential + "=" },
  { credential, email: "other@example.test" },
  { credential, userId: "another-user" },
  { credential, destination: "/admin" },
  { credential, role: "ADMIN_PLATFORM" },
  { credential, sessionId: "existing-session" },
  { credential, expiresAt: "2099-01-01" },
  Object.create({ credential }),
  { credential, [Symbol("extra")]: true },
]) {
  assert.equal(
    parseConfirmationBody(invalid),
    null,
  );
}

let accessorExecuted = false;

const accessor = Object.defineProperty(
  {},
  "credential",
  {
    get() {
      accessorExecuted = true;
      return credential;
    },
  },
);

assert.equal(
  parseConfirmationBody(accessor),
  null,
);

assert.equal(accessorExecuted, false);

console.log("PASS_BROWSER_AUTHORITY_INJECTION_DENIAL");

for (const allowed of [
  "application/json",
  "application/json; charset=utf-8",
  "Application/JSON",
]) {
  assert.equal(
    permitsConfirmationMediaType(allowed),
    true,
  );
}

for (const denied of [
  null,
  "",
  "text/plain",
  "application/x-www-form-urlencoded",
  "multipart/form-data",
  "application/jsonp",
  "application/json; charset=utf-16",
]) {
  assert.equal(
    permitsConfirmationMediaType(denied),
    false,
  );
}

console.log("PASS_CONFIRMATION_MEDIA_TYPE_POLICY");

assert.equal(
  transitionConfirmation(
    "INITIAL",
    "CONFIRM",
  ),
  "INITIAL",
);

assert.equal(
  transitionConfirmation(
    "INITIAL",
    "CREDENTIAL_AVAILABLE",
  ),
  "READY",
);

assert.equal(
  transitionConfirmation(
    "READY",
    "ACCEPT",
  ),
  "READY",
);

console.log("PASS_NO_AUTOMATIC_CONFIRMATION");

assert.equal(
  transitionConfirmation(
    "READY",
    "CONFIRM",
  ),
  "SUBMITTING",
);

assert.equal(
  transitionConfirmation(
    "SUBMITTING",
    "CONFIRM",
  ),
  "SUBMITTING",
);

console.log("PASS_SUBMISSION_STATE_BOUNDARY");

assert.equal(
  transitionConfirmation(
    "SUBMITTING",
    "ACCEPT",
  ),
  "COMPLETE",
);

assert.equal(
  transitionConfirmation(
    "COMPLETE",
    "CONFIRM",
  ),
  "COMPLETE",
);

assert.equal(
  transitionConfirmation(
    "SUBMITTING",
    "REJECT",
  ),
  "FAILED",
);

assert.equal(
  transitionConfirmation(
    "FAILED",
    "CONFIRM",
  ),
  "FAILED",
);

assert.equal(
  transitionConfirmation(
    "INITIAL",
    "CREDENTIAL_UNAVAILABLE",
  ),
  "FAILED",
);

console.log("PASS_TERMINAL_CONFIRMATION_STATES");

assert.equal(
  RECIPIENT_CONFIRMATION_FAILURE.ok,
  false,
);

assert.deepEqual(
  Object.keys(
    RECIPIENT_CONFIRMATION_FAILURE,
  ).sort(),
  ["message", "ok"],
);

assert.ok(
  !JSON.stringify(
    RECIPIENT_CONFIRMATION_FAILURE,
  ).includes(credential),
);

console.log("PASS_NEUTRAL_FAILURE_CONTRACT");

console.log(
  "PASS_CONFIRMATION_REGRESSION_GROUPS_11_OF_11",
);
