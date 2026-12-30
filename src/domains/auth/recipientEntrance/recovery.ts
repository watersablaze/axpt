import {
  issueRecipientEntrance,
  type RecipientEntranceIssueDependencies,
} from "./authentication";

import {
  resolveRecipientEntranceDestination,
} from "./destination";

export const RECIPIENT_RECOVERY_RESPONSE = Object.freeze({
  ok: true as const,
  message:
    "If access is available for this address, " +
    "secure entrance correspondence will be sent.",
});

export type RecipientRecoveryDependencies = {
  /*
   * Mandatory durable admission control.
   *
   * Must apply before identity lookup, including
   * unknown addresses and unauthorized destinations.
   *
   * Request origin must be established by the
   * trusted HTTP infrastructure adapter.
   */
  admitRequest(input: {
    email: string;
    destination: string;
    requestOrigin: string;
    now: Date;
  }): Promise<boolean>;

  transportReady(): boolean;

  issuance: RecipientEntranceIssueDependencies;

  /*
   * Immediate server-side delivery only.
   *
   * No raw credential persistence, application
   * logging, or credential-bearing response.
   */
  deliver(input: {
    email: string;
    credential: string;
    expiresAt: Date;
  }): Promise<"accepted" | "failed" | "unknown">;

  /*
   * Retire only the exact undelivered challenge.
   * Never revoke a newer replacement or session.
   */
  retireUndelivered(input: {
    credential: string;
    email: string;
    destination: string;
    now: Date;
  }): Promise<void>;
};

export async function requestRecipientRecovery(
  dependencies: RecipientRecoveryDependencies,
  input: {
    email: unknown;
    destination: unknown;
    requestOrigin: string;
    now: Date;
  },
): Promise<typeof RECIPIENT_RECOVERY_RESPONSE> {
  const response = RECIPIENT_RECOVERY_RESPONSE;

  if (
    !input.requestOrigin ||
    input.requestOrigin.length > 256 ||
    !Number.isFinite(input.now.getTime())
  ) {
    return response;
  }

  const email =
    typeof input.email === "string" &&
    input.email.length <= 254
      ? input.email.trim().toLowerCase()
      : "";

  const destination =
    resolveRecipientEntranceDestination(
      input.destination,
    );

  try {
    const admitted = await dependencies.admitRequest({
      email,
      destination: destination ?? "",
      requestOrigin: input.requestOrigin,
      now: input.now,
    });

    if (!admitted) return response;

    if (
      !email ||
      !destination ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !dependencies.transportReady()
    ) {
      return response;
    }

    const issued = await issueRecipientEntrance(
      dependencies.issuance,
      {
        email,
        destination,
        now: input.now,
      },
    );

    if (!issued) return response;

    let outcome: "accepted" | "failed" | "unknown";

    try {
      outcome = await dependencies.deliver({
        email: issued.recipientEmail,
        credential: issued.credential,
        expiresAt: issued.expiresAt,
      });
    } catch {
      outcome = "unknown";
    }

    /*
     * An ambiguous provider result may represent
     * successful delivery. Preserve its validity.
     *
     * Definitively failed delivery permits exact
     * challenge retirement.
     */
    if (outcome === "failed") {
      await dependencies.retireUndelivered({
        credential: issued.credential,
        email: issued.recipientEmail,
        destination,
        now: new Date(),
      });
    }

    return response;
  } catch {
    /*
     * Do not disclose eligibility, infrastructure
     * failure, credentials or provider errors.
     */
    return response;
  }
}
