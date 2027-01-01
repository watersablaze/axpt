import {
  isRecipientEntranceCredential,
} from "./credential";

import {
  RECIPIENT_CONFIRMATION_BODY_LIMIT,
  parseConfirmationBody,
  permitsConfirmationMediaType,
} from "./confirmationPolicy";

export type ConfirmationOriginPolicy =
  (request: Request) => boolean;

/*
 * The route must explicitly supply the
 * established same-origin security policy.
 *
 * There is deliberately no permissive default.
 */
export async function readConfirmationRequest(
  request: Request,
  permitsOrigin: ConfirmationOriginPolicy,
): Promise<{ credential: string } | null> {
  try {
    if (request.method !== "POST") {
      return null;
    }

    if (!permitsOrigin(request)) {
      return null;
    }

    if (
      !permitsConfirmationMediaType(
        request.headers.get("content-type"),
      )
    ) {
      return null;
    }

    const encoding =
      request.headers.get("content-encoding");

    if (
      encoding !== null &&
      encoding.trim().toLowerCase() !== "identity"
    ) {
      return null;
    }

    const declared =
      request.headers.get("content-length");

    let declaredLength: number | null = null;

    if (declared !== null) {
      if (!/^[0-9]+$/.test(declared)) {
        return null;
      }

      declaredLength = Number(declared);

      if (
        !Number.isSafeInteger(declaredLength) ||
        declaredLength < 1 ||
        declaredLength >
          RECIPIENT_CONFIRMATION_BODY_LIMIT
      ) {
        return null;
      }
    }

    if (!request.body || request.bodyUsed) {
      return null;
    }

    const reader = request.body.getReader();

    const bytes = new Uint8Array(
      RECIPIENT_CONFIRMATION_BODY_LIMIT,
    );

    let received = 0;
    let completed = false;

    try {
      while (true) {
        const result = await reader.read();

        if (result.done) {
          completed = true;
          break;
        }

        const chunk = result.value;

        if (
          !(chunk instanceof Uint8Array) ||
          chunk.byteLength >
            RECIPIENT_CONFIRMATION_BODY_LIMIT -
            received
        ) {
          return null;
        }

        bytes.set(chunk, received);
        received += chunk.byteLength;
      }

      if (
        received === 0 ||
        (
          declaredLength !== null &&
          received !== declaredLength
        )
      ) {
        return null;
      }

      const decoded = new TextDecoder(
        "utf-8",
        { fatal: true },
      ).decode(bytes.subarray(0, received));

      /*
       * Require one literal credential field.
       * Reject duplicate JSON keys, escaped keys
       * and alternative credential representations.
       */
      if (
        !/^\s*\{\s*"credential"\s*:\s*"[A-Za-z0-9_-]{43}"\s*\}\s*$/.test(
          decoded,
        )
      ) {
        return null;
      }

      const parsed = parseConfirmationBody(
        JSON.parse(decoded),
      );

      if (
        !parsed ||
        !isRecipientEntranceCredential(
          parsed.credential,
        )
      ) {
        return null;
      }

      return parsed;
    } finally {
      bytes.fill(0);

      if (!completed) {
        void reader.cancel().catch(() => {});
      }

      reader.releaseLock();
    }
  } catch {
    return null;
  }
}
