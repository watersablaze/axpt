import "server-only";

import { prisma } from "@/infrastructure/db/prisma";

import {
  RECIPIENT_ENTRANCE_POLICY,
} from "./credential";

import type {
  RedeemedRecipientSession,
} from "./confirmationFinality";

/*
 * Invalidate only the exact recipient-link
 * session associated with the consumed
 * challenge and its original destination.
 */
export async function containRecipientSession(
  session: RedeemedRecipientSession,
): Promise<boolean> {
  const now = new Date();

  const binding = {
    id: session.sessionId,
    tokenId: session.tokenId,
    userId: session.userId,
    authenticationMethod:
      "RECIPIENT_EMAIL_LINK" as const,
    expiresAt: session.expiresAt,

    recipientEntranceChallenge: {
      is: {
        policy: RECIPIENT_ENTRANCE_POLICY,
        userId: session.userId,
        recipientEmail: session.email,
        destination: session.destination,
        sessionId: session.sessionId,
        consumedAt: {
          not: null,
        },
      },
    },
  };

  try {
    const result =
      await prisma.session.updateMany({
        where: {
          ...binding,
          invalidatedAt: null,
        },

        data: {
          invalidatedAt: now,
        },
      });

    if (result.count === 1) {
      return true;
    }

    if (result.count !== 0) {
      return false;
    }

    /*
     * Idempotent confirmation is permitted
     * only for the same persisted binding.
     */
    const retained =
      await prisma.session.findFirst({
        where: {
          ...binding,
          invalidatedAt: {
            not: null,
          },
        },
        select: {
          id: true,
        },
      });

    return retained?.id === session.sessionId;
  } catch {
    return false;
  }
}
