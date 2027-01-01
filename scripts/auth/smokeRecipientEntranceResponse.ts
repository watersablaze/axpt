import assert from "node:assert/strict";

import {
  createConfirmationResponse,
  RECIPIENT_CONFIRMATION_COOKIE,
} from "../../src/domains/auth/recipientEntrance/confirmationResponse";

import {
  RECIPIENT_CONFIRMATION_FAILURE,
} from "../../src/domains/auth/recipientEntrance/confirmationPolicy";

import type {
  ConfirmationFinalityResult,
} from "../../src/domains/auth/recipientEntrance/confirmationFinality";

const now = new Date(
  Math.floor(Date.now() / 1000) * 1000,
);

const expiry = new Date(
  now.getTime() + 60000,
);

const token =
  "syntheticHeader.syntheticPayload.syntheticSignature";

const established = {
  status: "ESTABLISHED",
  token,
  destination:
    "/french-ward/profile/edition-04",
  expiresAt: expiry,
} satisfies ConfirmationFinalityResult;

async function main() {
  const response =
    createConfirmationResponse(
      established,
      now,
    );

  assert.equal(response.status, 200);

  assert.deepEqual(
    await response.json(),
    {
      ok: true,
      destination: established.destination,
    },
  );

  console.log("PASS_EXACT_SUCCESS_RESPONSE");

  const cookie =
    response.cookies.get(
      RECIPIENT_CONFIRMATION_COOKIE,
    );

  assert.ok(cookie);

  assert.equal(
    cookie.name,
    "axpt_recipient_session",
  );

  assert.equal(cookie.value, token);

  assert.equal(
    response.cookies.getAll().length,
    1,
  );

  console.log("PASS_EXCLUSIVE_RECIPIENT_COOKIE");

  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.sameSite, "strict");

  console.log("PASS_COOKIE_SECURITY_ATTRIBUTES");

  assert.equal(cookie.path, "/");
  assert.equal(cookie.domain, undefined);

  console.log("PASS_HOST_ONLY_COOKIE_SCOPE");

  const persistedCookieExpiry = cookie.expires;

  assert.ok(
    persistedCookieExpiry instanceof Date,
    "EXPECTED_COOKIE_EXPIRY_DATE",
  );

  assert.equal(
    persistedCookieExpiry.getTime(),
    expiry.getTime(),
  );

  console.log("PASS_PERSISTED_EXPIRY_CORRESPONDENCE");

  const serialized =
    response.headers.get("set-cookie");

  assert.ok(serialized);

  assert.match(serialized, /HttpOnly/i);
  assert.match(serialized, /Secure/i);
  assert.match(serialized, /SameSite=Strict/i);

  assert.ok(
    !/;\s*Domain=/i.test(serialized),
  );

  console.log("PASS_SERIALIZED_COOKIE_ATTRIBUTES");

  assert.equal(
    response.headers.get("location"),
    null,
  );

  for (const [name, value] of response.headers) {
    if (name.toLowerCase() !== "set-cookie") {
      assert.ok(!value.includes(token));
    }
  }

  const bodyResponse =
    createConfirmationResponse(
      established,
      now,
    );

  assert.ok(
    !(await bodyResponse.text()).includes(token),
  );

  assert.equal(
    response.headers.has(
      "x-middleware-set-cookie",
    ),
    false,
  );

  assert.equal(
    response.headers.get("set-cookie"),
    serialized,
  );

  console.log("PASS_TOKEN_TRANSPORT_ISOLATION");

  for (const status of [
    "DENIED",
    "CONTAINMENT_REQUIRED",
  ] as const) {
    const failure =
      createConfirmationResponse(
        { status },
        now,
      );

    assert.equal(failure.status, 403);

    assert.deepEqual(
      await failure.json(),
      RECIPIENT_CONFIRMATION_FAILURE,
    );

    assert.equal(
      failure.headers.get("set-cookie"),
      null,
    );
  }

  console.log("PASS_NEUTRAL_FAILURE_EQUIVALENCE");

  for (const result of [
    established,
    { status: "DENIED" } as const,
    { status: "CONTAINMENT_REQUIRED" } as const,
  ]) {
    const secured =
      createConfirmationResponse(
        result,
        now,
      );

    assert.match(
      secured.headers.get("cache-control") ?? "",
      /no-store/,
    );

    assert.equal(
      secured.headers.get("referrer-policy"),
      "no-referrer",
    );

    assert.equal(
      secured.headers.get("x-content-type-options"),
      "nosniff",
    );

    assert.equal(
      secured.headers.get("x-frame-options"),
      "DENY",
    );
  }

  console.log("PASS_SECURITY_HEADERS_ALL_OUTCOMES");

  for (const destination of [
    "/admin",
    "//untrusted.example.test",
    "https://untrusted.example.test",
    "/transaction-intake",
  ]) {
    assert.throws(
      () => createConfirmationResponse(
        {
          ...established,
          destination,
        },
        now,
      ),
      /RECIPIENT_RESPONSE_CONTRACT_FAILURE/,
    );
  }

  console.log("PASS_DESTINATION_REVALIDATION");

  for (const expiresAt of [
    now,
    new Date(NaN),
    new Date(now.getTime() - 1000),
    new Date(
      now.getTime() +
        8 * 24 * 60 * 60 * 1000,
    ),
  ]) {
    assert.throws(
      () => createConfirmationResponse(
        {
          ...established,
          expiresAt,
        },
        now,
      ),
      /RECIPIENT_RESPONSE_CONTRACT_FAILURE/,
    );
  }

  console.log("PASS_EXPIRY_BOUNDARY_ENFORCEMENT");

  for (const invalid of [
    "",
    "not-a-jwt",
    "header.payload.signature\n",
    "header.payload.signature; Domain=example.test",
    "a".repeat(3500) + ".b.c",
  ]) {
    assert.throws(
      () => createConfirmationResponse(
        {
          ...established,
          token: invalid,
        },
        now,
      ),
      /RECIPIENT_RESPONSE_CONTRACT_FAILURE/,
    );
  }

  console.log("PASS_UNSAFE_COOKIE_VALUE_DENIAL");

  console.log(
    "PASS_RESPONSE_REGRESSION_GROUPS_12_OF_12",
  );
}

main().catch(error => {
  console.error(
    "RESPONSE_QUALIFICATION_FAILED",
    error?.code ?? error?.name ?? "UNKNOWN",
  );

  process.exitCode = 1;
});
