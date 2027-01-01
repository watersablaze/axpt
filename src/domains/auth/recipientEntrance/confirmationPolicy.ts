/*
 * Shared recipient entrance confirmation.
 *
 * Browser-safe input policy only.
 * No authentication, persistence, authority,
 * signing or credential generation.
 */

export const RECIPIENT_CONFIRMATION_PATH =
  "/entrance/confirm";

export const RECIPIENT_CONFIRMATION_ENDPOINT =
  "/api/auth/entrance/confirm";

export const RECIPIENT_CONFIRMATION_BODY_LIMIT =
  256;

export const RECIPIENT_CONFIRMATION_FAILURE =
  Object.freeze({
    ok: false as const,
    message:
      "This secure entrance could not be completed. " +
      "Please request a new entrance link.",
  });

/*
 * A canonical unpadded base64url representation
 * of 32 bytes has 43 characters.
 *
 * The final character is constrained by the
 * two unused padding bits.
 *
 * This browser-safe structural check does not
 * replace the authoritative server credential
 * validation and redemption mechanism.
 */
export function isConfirmationCredential(
  value: unknown,
): value is string {
  return (
    typeof value === "string" &&
    value.length === 43 &&
    /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(
      value,
    )
  );
}

export function extractConfirmationCredential(
  fragment: unknown,
): string | null {
  if (
    typeof fragment !== "string" ||
    fragment.length !== 44 ||
    fragment[0] !== "#"
  ) {
    return null;
  }

  const credential = fragment.slice(1);

  return isConfirmationCredential(credential)
    ? credential
    : null;
}

/*
 * Accept exactly one input field.
 *
 * Identity, destination, authority and session
 * attributes cannot be supplied by the browser.
 */
export function parseConfirmationBody(
  value: unknown,
): { credential: string } | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return null;
  }

  const prototype = Object.getPrototypeOf(value);

  if (
    prototype !== Object.prototype &&
    prototype !== null
  ) {
    return null;
  }

  const keys = Reflect.ownKeys(value);

  if (
    keys.length !== 1 ||
    keys[0] !== "credential"
  ) {
    return null;
  }

  const descriptor =
    Object.getOwnPropertyDescriptor(
      value,
      "credential",
    );

  if (
    !descriptor ||
    !("value" in descriptor) ||
    !isConfirmationCredential(descriptor.value)
  ) {
    return null;
  }

  return {
    credential: descriptor.value,
  };
}

export function permitsConfirmationMediaType(
  value: string | null,
): boolean {
  if (!value) return false;

  return /^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(
    value.trim(),
  );
}

export type ConfirmationState =
  | "INITIAL"
  | "READY"
  | "SUBMITTING"
  | "FAILED"
  | "COMPLETE";

export type ConfirmationEvent =
  | "CREDENTIAL_AVAILABLE"
  | "CREDENTIAL_UNAVAILABLE"
  | "CONFIRM"
  | "REJECT"
  | "ACCEPT";

export function transitionConfirmation(
  state: ConfirmationState,
  event: ConfirmationEvent,
): ConfirmationState {
  switch (state) {
    case "INITIAL":
      if (event === "CREDENTIAL_AVAILABLE") {
        return "READY";
      }

      if (event === "CREDENTIAL_UNAVAILABLE") {
        return "FAILED";
      }

      return state;

    case "READY":
      return event === "CONFIRM"
        ? "SUBMITTING"
        : state;

    case "SUBMITTING":
      if (event === "ACCEPT") return "COMPLETE";
      if (event === "REJECT") return "FAILED";

      return state;

    case "FAILED":
    case "COMPLETE":
      return state;
  }
}
