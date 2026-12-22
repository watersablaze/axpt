import "server-only";

import { cookies } from "next/headers";
import { Prisma } from "@prisma/client";

import { prisma } from "@/infrastructure/db/prisma";
import { SIGNING_SECRET } from "@/infrastructure/env/secrets";

import {
  deriveRecipientSessionKey,
  verifyRecipientSessionEnvelope,
} from "./sessionSigning";

import {
  verifySignedPersistedSession,
} from "@/lib/auth/verifySignedPersistedSession";

import {
  resolveRecipientSessionBinding,
} from "./sessionPolicy";

import {
  resolveRecipientEntranceDestination,
} from "./destination";

import type {
  RecipientAuthorityResolver,
  RecipientEntranceTransactionClient,
} from "./transactionalAdapter";

export const RECIPIENT_SESSION_COOKIE =
  "axpt_recipient_session";

export async function readRecipientSession(
  requestedDestination: string,
  resolveAuthority: RecipientAuthorityResolver,
) {
  const destination =
    resolveRecipientEntranceDestination(
      requestedDestination,
    );

  if (!destination) return null;

  const cookieStore = await cookies();

  const token =
    cookieStore.get(RECIPIENT_SESSION_COOKIE)?.value;

  return verifyRecipientSessionToken(
    token,
    destination,
    resolveAuthority,
  );
}

export async function verifyRecipientSessionToken(
  token: string | undefined,
  requestedDestination: string,
  resolveAuthority: RecipientAuthorityResolver,
) {
  const destination =
    resolveRecipientEntranceDestination(
      requestedDestination,
    );

  if (!destination) return null;

  if (!token) return null;

  if (!await verifyRecipientSessionEnvelope(
    token,
    SIGNING_SECRET,
  )) {
    return null;
  }

  try {
    return await prisma.$transaction(async (
      tx: RecipientEntranceTransactionClient,
    ) => {
      const now = new Date();

      const verified =
        await verifySignedPersistedSession(
          token,
          deriveRecipientSessionKey(SIGNING_SECRET),
          async tokenId =>
            tx.session.findUnique({
              where: { tokenId },
              select: {
                id: true,
                userId: true,
                status: true,
                expiresAt: true,
                invalidatedAt: true,
                endedAt: true,
              },
            }),
          now,
        );

      if (
        !verified?.persistedSessionId ||
        typeof verified.email !== "string" ||
        !verified.email
      ) {
        return null;
      }

      const session = await tx.session.findUnique({
        where: {
          id: verified.persistedSessionId,
        },
        select: {
          id: true,
          userId: true,
          status: true,
          authenticationMethod: true,
          expiresAt: true,
          endedAt: true,
          invalidatedAt: true,
          recipientEntranceChallenge: {
            select: {
              policy: true,
              userId: true,
              recipientEmail: true,
              destination: true,
              consumedAt: true,
              revokedAt: true,
              sessionId: true,
            },
          },
        },
      });

      if (!session || !session.expiresAt) {
        return null;
      }

      const binding = resolveRecipientSessionBinding(
        {
          ...session,
          expiresAt: session.expiresAt,
        },
        {
          userId: verified.userId,
          email: verified.email,
          destination,
          now,
        },
      );

      if (!binding) return null;

      const user = await tx.user.findUnique({
        where: { id: binding.userId },
        select: { email: true },
      });

      if (
        !user ||
        user.email !== binding.email
      ) {
        return null;
      }

      if (!await resolveAuthority(tx, {
        userId: binding.userId,
        email: binding.email,
        destination: binding.destination,
        now,
      })) {
        return null;
      }

      /*
       * Deliberately not a canonical Principal.
       * No roles, permissions, governing standing,
       * commercial or transfer authority returned.
       */
      return binding;
    }, {
      isolationLevel:
        Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 10000,
      timeout: 30000,
    });
  } catch {
    return null;
  }
}
