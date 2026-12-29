import assert from "node:assert/strict";

import {
  generateRecipientEntranceCredential,
  hashRecipientEntranceCredential,
  isRecipientEntranceCredential,
  isRecipientEntranceChallengeCurrent,
  recipientEntranceExpiry,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  resolveRecipientEntranceDestination,
} from "../../src/domains/auth/recipientEntrance/destination";

const now = new Date("2026-12-22T00:00:00Z");

const credentials = Array.from(
  { length: 128 },
  generateRecipientEntranceCredential,
);

assert.equal(new Set(credentials).size, 128);

for (const credential of credentials) {
  assert.equal(isRecipientEntranceCredential(credential), true);
  const hash = hashRecipientEntranceCredential(credential);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.notEqual(hash, credential);
  assert.equal(
    hashRecipientEntranceCredential(credential),
    hash,
  );
}

assert.equal(
  isRecipientEntranceCredential("123456"),
  false,
);

assert.throws(() =>
  hashRecipientEntranceCredential("invalid"),
);

const challenge = {
  expiresAt: recipientEntranceExpiry(now),
  consumedAt: null,
  revokedAt: null,
};

assert.equal(
  isRecipientEntranceChallengeCurrent(challenge, now),
  true,
);

assert.equal(
  isRecipientEntranceChallengeCurrent(
    challenge,
    challenge.expiresAt,
  ),
  false,
);

assert.equal(
  isRecipientEntranceChallengeCurrent(
    { ...challenge, consumedAt: now },
    now,
  ),
  false,
);

assert.equal(
  isRecipientEntranceChallengeCurrent(
    { ...challenge, revokedAt: now },
    now,
  ),
  false,
);

assert.equal(
  resolveRecipientEntranceDestination("/transaction-intake"),
  "/french-ward/transaction-intake",
);

for (const path of [
  "/chambers/komaas",
  "/french-ward/profile",
  "/french-ward/profile/edition-04",
  "/french-ward/transaction-intake",
  "/studio-room/TEST-001",
]) {
  assert.equal(
    resolveRecipientEntranceDestination(path),
    path,
  );
}

for (const path of [
  "/admin",
  "/admin/control-center",
  "/api/auth/login/verify",
  "/representative",
  "//external.example",
  "https://external.example",
  "/\\external.example",
  "/%2fexternal.example",
  "/chambers/komaas/../admin",
  "/chambers/komaas?next=/admin",
]) {
  assert.equal(
    resolveRecipientEntranceDestination(path),
    null,
  );
}

console.log("PASS_CREDENTIAL_GENERATION");
console.log("PASS_DOMAIN_SEPARATED_HASHING");
console.log("PASS_EXPIRY_BOUNDARY");
console.log("PASS_CONSUMED_CHALLENGE_DENIAL");
console.log("PASS_REVOKED_CHALLENGE_DENIAL");
console.log("PASS_CANONICAL_LOI_DESTINATION");
console.log("PASS_RECIPIENT_DESTINATIONS");
console.log("PASS_UNAUTHORIZED_DESTINATION_DENIAL");
