import {
  readConfirmationRequest,
} from "./confirmationRequest";

import {
  isSameOriginMutation,
} from "../isSameOriginMutation";

import {
  resolveRecipientEntranceDestination,
} from "./destination";

import type {
  redeemRecipientEntrance,
} from "./authentication";

export type RedeemedRecipientSession =
  NonNullable<
    Awaited<
      ReturnType<typeof redeemRecipientEntrance>
    >
  >;

export type ConfirmationFinalityDependencies = {
  redeem(
    credential: string,
  ): Promise<RedeemedRecipientSession | null>;

  sign(
    session: RedeemedRecipientSession,
  ): Promise<string>;

  invalidate(
    session: RedeemedRecipientSession,
  ): Promise<boolean>;

  now(): Date;
};

export type ConfirmationFinalityResult =
  | {
      status: "ESTABLISHED";
      token: string;
      destination: string;
      expiresAt: Date;
    }
  | {
      status: "DENIED";
    }
  | {
      status: "CONTAINMENT_REQUIRED";
    };

/*
 * Internal server-side orchestration.
 *
 * ESTABLISHED contains sensitive transport
 * material and must never be serialized
 * directly into a response body.
 */
export async function establishRecipientConfirmation(
  request: Request,
  dependencies: ConfirmationFinalityDependencies,
): Promise<ConfirmationFinalityResult> {
  const denied = {
    status: "DENIED",
  } as const;

  const input = await readConfirmationRequest(
    request,
    isSameOriginMutation,
  );

  if (!input) {
    return denied;
  }

  let session: RedeemedRecipientSession | null;

  try {
    session = await dependencies.redeem(
      input.credential,
    );
  } catch {
    return denied;
  }

  if (!session) {
    return denied;
  }

  /*
   * After redemption, any failure must
   * contain the exact newly created session.
   */
  try {
    const destination =
      resolveRecipientEntranceDestination(
        session.destination,
      );

    const now = dependencies.now().getTime();

    const expiry =
      session.expiresAt.getTime();

    if (
      !destination ||
      destination !== session.destination ||
      !session.sessionId ||
      !session.tokenId ||
      !session.userId ||
      !session.email ||
      !Number.isFinite(now) ||
      !Number.isFinite(expiry) ||
      expiry <= now
    ) {
      throw new Error(
        "INVALID_REDEEMED_SESSION",
      );
    }

    const token = await dependencies.sign(
      session,
    );

    const signedAt =
      dependencies.now().getTime();

    if (
      typeof token !== "string" ||
      token.length === 0 ||
      !Number.isFinite(signedAt) ||
      expiry <= signedAt
    ) {
      throw new Error(
        "INVALID_SESSION_FINALITY",
      );
    }

    return {
      status: "ESTABLISHED",
      token,
      destination,
      expiresAt: new Date(expiry),
    };
  } catch {
    try {
      const contained =
        await dependencies.invalidate(session);

      if (contained === true) {
        return denied;
      }
    } catch {
      // Do not disclose internal failure details.
    }

    return {
      status: "CONTAINMENT_REQUIRED",
    };
  }
}
