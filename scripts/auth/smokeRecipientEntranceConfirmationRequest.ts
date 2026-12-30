import assert from "node:assert/strict";

import {
  generateRecipientEntranceCredential,
} from "../../src/domains/auth/recipientEntrance/credential";

import {
  readConfirmationRequest,
} from "../../src/domains/auth/recipientEntrance/confirmationRequest";

const origin = "https://axpt.io";

const endpoint =
  origin + "/api/auth/entrance/confirm";

const credential =
  generateRecipientEntranceCredential();

const body = JSON.stringify({ credential });

/*
 * Synthetic origin predicate for reader tests.
 * Production must use the established helper.
 */
const permitsOrigin = (request: Request) =>
  request.headers.get("origin") === origin;

function request(
  payload: BodyInit | null = body,
  headers: Record<string, string> = {},
  method = "POST",
): Request {
  return new Request(endpoint, {
    method,
    headers: {
      origin,
      "content-type": "application/json",
      ...headers,
    },
    body: payload,
  });
}

async function main() {
  assert.deepEqual(
    await readConfirmationRequest(
      request(),
      permitsOrigin,
    ),
    { credential },
  );

  console.log("PASS_VALID_CONFIRMATION_REQUEST");

  assert.equal(
    await readConfirmationRequest(
      request(null, {}, "GET"),
      permitsOrigin,
    ),
    null,
  );

  console.log("PASS_POST_ONLY_ENFORCEMENT");

  for (const invalid of [
    "",
    "https://untrusted.example.test",
    "null",
  ]) {
    assert.equal(
      await readConfirmationRequest(
        request(body, { origin: invalid }),
        permitsOrigin,
      ),
      null,
    );
  }

  console.log("PASS_ORIGIN_POLICY_DENIAL");

  assert.equal(
    await readConfirmationRequest(
      request(),
      () => {
        throw new Error("SYNTHETIC_POLICY_FAILURE");
      },
    ),
    null,
  );

  console.log("PASS_ORIGIN_POLICY_FAIL_CLOSED");

  for (const media of [
    "text/plain",
    "application/x-www-form-urlencoded",
    "application/jsonp",
  ]) {
    assert.equal(
      await readConfirmationRequest(
        request(body, {
          "content-type": media,
        }),
        permitsOrigin,
      ),
      null,
    );
  }

  console.log("PASS_MEDIA_TYPE_ENFORCEMENT");

  assert.equal(
    await readConfirmationRequest(
      request(body, {
        "content-encoding": "gzip",
      }),
      permitsOrigin,
    ),
    null,
  );

  console.log("PASS_UNSUPPORTED_ENCODING_DENIAL");

  for (const length of [
    "257",
    "-1",
    "0",
    "1.5",
    "NaN",
    "1,2",
    "999999999999999999999",
  ]) {
    assert.equal(
      await readConfirmationRequest(
        request(body, {
          "content-length": length,
        }),
        permitsOrigin,
      ),
      null,
    );
  }

  console.log("PASS_DECLARED_LENGTH_ENFORCEMENT");

  const exactBody = body.padEnd(256, " ");

  assert.deepEqual(
    await readConfirmationRequest(
      request(exactBody),
      permitsOrigin,
    ),
    { credential },
  );

  assert.equal(
    await readConfirmationRequest(
      request(body.padEnd(257, " ")),
      permitsOrigin,
    ),
    null,
  );

  console.log("PASS_ACTUAL_BODY_SIZE_BOUNDARY");

  assert.equal(
    await readConfirmationRequest(
      request(body, {
        "content-length": "1",
      }),
      permitsOrigin,
    ),
    null,
  );

  console.log("PASS_DECLARED_ACTUAL_LENGTH_RECONCILIATION");

  const encoder = new TextEncoder();

  const streamed = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(body.slice(0, 20)),
      );

      controller.enqueue(
        encoder.encode(body.slice(20)),
      );

      controller.close();
    },
  });

  const streamRequest = (
    stream: ReadableStream<Uint8Array>,
  ) =>
    new Request(endpoint, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
      },
      body: stream,
      duplex: "half",
    } as RequestInit & { duplex: "half" });

  assert.deepEqual(
    await readConfirmationRequest(
      streamRequest(streamed),
      permitsOrigin,
    ),
    { credential },
  );

  console.log("PASS_FRAGMENTED_STREAM_RECONSTRUCTION");

  let cancelled = false;

  const oversized =
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new Uint8Array(200),
        );

        controller.enqueue(
          new Uint8Array(57),
        );
      },

      cancel() {
        cancelled = true;
      },
    });

  assert.equal(
    await readConfirmationRequest(
      streamRequest(oversized),
      permitsOrigin,
    ),
    null,
  );

  assert.equal(cancelled, true);

  console.log("PASS_STREAM_OVERFLOW_CANCELLATION");

  for (const malformed of [
    "",
    "{",
    "null",
    "[]",
    "{}",
    JSON.stringify({
      credential,
      destination: "/admin",
    }),
    '{"credential":"' + credential +
      '","credential":"' + credential + '"}',
    '{"\\u0063redential":"' +
      credential + '"}',
    JSON.stringify({
      credential: credential + "=",
    }),
  ]) {
    assert.equal(
      await readConfirmationRequest(
        request(malformed),
        permitsOrigin,
      ),
      null,
    );
  }

  console.log("PASS_AMBIGUOUS_PAYLOAD_DENIAL");

  assert.equal(
    await readConfirmationRequest(
      request(new Uint8Array([0xff, 0xfe])),
      permitsOrigin,
    ),
    null,
  );

  console.log("PASS_INVALID_UTF8_DENIAL");

  const consumed = request();

  await consumed.text();

  assert.equal(
    await readConfirmationRequest(
      consumed,
      permitsOrigin,
    ),
    null,
  );

  console.log("PASS_CONSUMED_BODY_DENIAL");

  const failed =
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(
          new Error("SYNTHETIC_STREAM_FAILURE"),
        );
      },
    });

  assert.equal(
    await readConfirmationRequest(
      streamRequest(failed),
      permitsOrigin,
    ),
    null,
  );

  console.log("PASS_STREAM_FAILURE_DENIAL");

  console.log(
    "PASS_REQUEST_REGRESSION_GROUPS_15_OF_15",
  );
}

main().catch(error => {
  console.error(
    "REQUEST_QUALIFICATION_FAILED",
    error?.code ?? error?.name ?? "UNKNOWN",
  );

  process.exitCode = 1;
});
