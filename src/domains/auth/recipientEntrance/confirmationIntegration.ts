import type { NextResponse } from "next/server";

import {
  establishRecipientConfirmation,
  type ConfirmationFinalityDependencies,
  type RedeemedRecipientSession,
} from "./confirmationFinality";

import {
  createConfirmationResponse,
  deniedConfirmationResponse,
} from "./confirmationResponse";

export type ConfirmationIntegrationDependencies =
  ConfirmationFinalityDependencies & {
    buildResponse?: typeof createConfirmationResponse;
  };

export type ConfirmationIntegrationResult = {
  response: NextResponse;
  disposition:
    | "ESTABLISHED"
    | "DENIED"
    | "CONTAINMENT_REQUIRED";
};

export async function integrateRecipientConfirmation(
  request: Request,
  dependencies: ConfirmationIntegrationDependencies,
): Promise<ConfirmationIntegrationResult> {
  /*
   * Retain the exact redemption binding only
   * within this server-side operation.
   */
  const binding: {
    session: RedeemedRecipientSession | null;
  } = {
    session: null,
  };

  const finality =
    await establishRecipientConfirmation(
      request,
      {
        ...dependencies,

        async redeem(credential) {
          const session =
            await dependencies.redeem(
              credential,
            );

          binding.session = session;

          return session;
        },
      },
    );

  if (finality.status !== "ESTABLISHED") {
    return {
      response: deniedConfirmationResponse(),
      disposition: finality.status,
    };
  }

  try {
    const buildResponse =
      dependencies.buildResponse ??
      createConfirmationResponse;

    const response = buildResponse(
      finality,
      dependencies.now(),
    );

    return {
      response,
      disposition: "ESTABLISHED",
    };
  } catch {
    /*
     * Response construction failed after
     * redemption and signing.
     */
    let contained = false;

    if (binding.session) {
      try {
        contained =
          await dependencies.invalidate(
            binding.session,
          );
      } catch {
        contained = false;
      }
    }

    return {
      response: deniedConfirmationResponse(),
      disposition: contained
        ? "DENIED"
        : "CONTAINMENT_REQUIRED",
    };
  } finally {
    binding.session = null;
  }
}
