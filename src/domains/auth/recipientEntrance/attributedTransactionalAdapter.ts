import "server-only";

import { randomUUID } from "node:crypto";

import {
  resolveAttributedProfileRecipientAuthority,
} from "./profileAttributedAuthorityAdapter";

import type {
  RecipientAuthorizationBinding,
} from "./profileAttributedAuthority";
import { Prisma } from "@prisma/client";

import { prisma } from "@/infrastructure/db/prisma";

import {
  RECIPIENT_ENTRANCE_POLICY,
  recipientEntranceExpiry,
  isRecipientEntranceChallengeCurrent,
} from "./credential";

import {
  resolveRecipientEntranceDestination,
} from "./destination";

import type {
  RecipientEntranceIssueDependencies,
  RecipientEntranceRedemptionDependencies,
} from "./authentication";

export type RecipientEntranceTransactionClient = Pick<
  typeof prisma,
  | "$queryRaw"
  | "user"
  | "session"
  | "recipientEntranceChallenge"
  | "institutionalAccessGrant"
  | "institutionalInstrument"
  | "instrumentEvidence"
  | "instrumentAuthority"
  | "instrumentDelegationAcceptance"
  | "domainEvent"
  | "frenchWardLoeInvitation"
  | "frenchWardGoverningOfficer"
  | "frenchWardInstitutionalParticipant"
>;

type Tx = RecipientEntranceTransactionClient;

const SESSION_LIFETIME_MS =
  7 * 24 * 60 * 60 * 1000;

const ISSUANCE_INTERVAL_MS = 60_000;

async function lockRecipient(
  tx: Tx,
  userId: string,
  email: string,
) {
  const rows = await tx.$queryRaw<
    Array<{ id: string }>
  >`
    SELECT id
    FROM "User"
    WHERE id = ${userId}
      AND email = ${email}
    FOR UPDATE
  `;

  return rows.length === 1;
}

async function lockAuthorization(
  tx: Tx,
  binding: RecipientAuthorizationBinding,
): Promise<boolean> {
  const grants = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM "InstitutionalAccessGrant"
    WHERE id = ${binding.institutionalGrantId}
      AND "revokedAt" IS NULL
    FOR NO KEY UPDATE
  `;

  if (grants.length !== 1) return false;

  if (binding.publicationAuthorityId !== null) {
    const authorities =
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM "InstrumentAuthority"
        WHERE id = ${binding.publicationAuthorityId}
          AND "revokedAt" IS NULL
        FOR NO KEY UPDATE
      `;

    if (authorities.length !== 1) return false;
  }

  return true;
}

async function transaction<T>(
  operation: (tx: Tx) => Promise<T>,
  conflictFallback: T,
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
        timeout: 30000,
      });
    } catch (error) {
      const serializationConflict =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (
          error.code === "P2034" ||
          (
            error.code === "P2010" &&
            "meta" in error &&
            typeof error.meta === "object" &&
            error.meta !== null &&
            "code" in error.meta &&
            error.meta.code === "40001"
          )
        );

      if (!serializationConflict) throw error;

      if (attempt === 2) return conflictFallback;

      await new Promise(resolve =>
        setTimeout(resolve, 20 * (attempt + 1)),
      );
    }
  }

  return conflictFallback;
}

export function createAttributedRecipientEntranceAdapters(
  metadata: {
    ip?: string | null;
    userAgent?: string | null;
  } = {},
): {
  issuance: RecipientEntranceIssueDependencies;
  redemption: RecipientEntranceRedemptionDependencies;
} {
  return {
    issuance: {
      async resolveEligibleRecipient(input) {
        return transaction(async tx => {
          const user = await tx.user.findUnique({
            where: { email: input.email },
            select: { id: true, email: true },
          });

          if (!user) return null;

          const allowed = await resolveAttributedProfileRecipientAuthority(tx, {
            userId: user.id,
            email: user.email,
            destination: input.destination,
            now: input.now,
          });

          return allowed
            ? { userId: user.id, email: user.email }
            : null;
        }, null);
      },

      async claimChallenge(input) {
        return transaction(async tx => {
          if (
            input.policy !== RECIPIENT_ENTRANCE_POLICY ||
            resolveRecipientEntranceDestination(
              input.destination,
            ) !== input.destination ||
            !/^[a-f0-9]{64}$/.test(input.credentialHash)
          ) {
            return false;
          }

          if (!await lockRecipient(
            tx,
            input.userId,
            input.recipientEmail,
          )) {
            return false;
          }

          let now = new Date();

          if (
            !Number.isFinite(input.issuedAt.getTime()) ||
            !Number.isFinite(input.expiresAt.getTime()) ||
            input.issuedAt > now ||
            input.expiresAt <= now ||
            input.expiresAt.getTime() !==
              recipientEntranceExpiry(input.issuedAt).getTime()
          ) {
            return false;
          }

          const authorization =
            await resolveAttributedProfileRecipientAuthority(tx, {
              userId: input.userId,
              email: input.recipientEmail,
              destination: input.destination,
              now,
            });

          if (!authorization) return false;

          if (!await lockAuthorization(tx, authorization)) {
            return false;
          }

          now = new Date();

          if (input.expiresAt <= now) return false;

          if (!await resolveAttributedProfileRecipientAuthority(tx, {
            userId: input.userId,
            email: input.recipientEmail,
            destination: input.destination,
            now,
            expectedAuthorization: authorization,
          })) return false;

          const recent =
            await tx.recipientEntranceChallenge.findFirst({
              where: {
                userId: input.userId,
                issuedAt: {
                  gt: new Date(
                    now.getTime() - ISSUANCE_INTERVAL_MS,
                  ),
                },
              },
              select: { id: true },
            });

          if (recent) return false;

          now = new Date();

          if (input.expiresAt <= now) return false;

          await tx.recipientEntranceChallenge.updateMany({
            where: {
              userId: input.userId,
              destination: input.destination,
              consumedAt: null,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });

          now = new Date();

          if (input.expiresAt <= now) {
            throw new Error(
              "RECIPIENT_ISSUANCE_EXPIRED_BEFORE_PERSISTENCE",
            );
          }

          await tx.recipientEntranceChallenge.create({
            data: {
              ...input,
              institutionalGrantId:
                authorization.institutionalGrantId,
              publicationAuthorityId:
                authorization.publicationAuthorityId,
              issuedAt: now,
              expiresAt: input.expiresAt,
            },
          });

          return true;
        }, false);
      },
    },

    redemption: {
      findChallenge(credentialHash) {
        return prisma.recipientEntranceChallenge.findUnique({
          where: { credentialHash },
        });
      },

      async redeemAtomically(input) {
        return transaction(async tx => {
          if (!await lockRecipient(
            tx,
            input.expectedUserId,
            input.expectedEmail,
          )) {
            return null;
          }

          let now = new Date();

          const challenge =
            await tx.recipientEntranceChallenge.findUnique({
              where: { id: input.challengeId },
            });

          if (
            !challenge ||
            challenge.policy !== RECIPIENT_ENTRANCE_POLICY ||
            challenge.credentialHash !== input.credentialHash ||
            challenge.userId !== input.expectedUserId ||
            challenge.recipientEmail !== input.expectedEmail ||
            challenge.destination !== input.expectedDestination ||
            challenge.sessionId !== null ||
            !isRecipientEntranceChallengeCurrent(
              challenge,
              now,
            ) ||
            resolveRecipientEntranceDestination(
              challenge.destination,
            ) !== challenge.destination
          ) {
            return null;
          }

          if (!challenge.institutionalGrantId) return null;

          const authorization: RecipientAuthorizationBinding = {
            institutionalGrantId:
              challenge.institutionalGrantId,
            publicationAuthorityId:
              challenge.publicationAuthorityId,
          };

          if (!await lockAuthorization(tx, authorization)) {
            return null;
          }

          now = new Date();

          const current = await
            tx.recipientEntranceChallenge.findUnique({
              where: { id: challenge.id },
            });

          if (
            !current ||
            current.sessionId !== null ||
            !isRecipientEntranceChallengeCurrent(
              current,
              now,
            )
          ) return null;

          if (!await resolveAttributedProfileRecipientAuthority(tx, {
            userId: challenge.userId,
            email: challenge.recipientEmail,
            destination: challenge.destination,
            now,
            expectedAuthorization: authorization,
          })) return null;

          now = new Date();

          if (!isRecipientEntranceChallengeCurrent(
            current,
            now,
          )) return null;

          const consumed =
            await tx.recipientEntranceChallenge.updateMany({
              where: {
                id: challenge.id,
                credentialHash: input.credentialHash,
                policy: RECIPIENT_ENTRANCE_POLICY,
                userId: input.expectedUserId,
                recipientEmail: input.expectedEmail,
                destination: input.expectedDestination,
                consumedAt: null,
                revokedAt: null,
                sessionId: null,
                expiresAt: { gt: now },
              },
              data: { consumedAt: now },
            });

          if (consumed.count !== 1) return null;

          const tokenId = randomUUID();

          const session = await tx.session.create({
            data: {
              userId: challenge.userId,
              tokenId,
              authenticationMethod: "RECIPIENT_EMAIL_LINK",
              status: "active",
              startedAt: now,
              expiresAt: new Date(
                now.getTime() + SESSION_LIFETIME_MS,
              ),
              ip: metadata.ip ?? null,
              userAgent: metadata.userAgent ?? null,
              deviceInfo: metadata.userAgent ?? null,
            },
            select: {
              id: true,
              expiresAt: true,
            },
          });

          if (
            !session.expiresAt ||
            !Number.isFinite(session.expiresAt.getTime()) ||
            session.expiresAt <= now
          ) {
            throw new Error(
              "INVALID_PERSISTED_RECIPIENT_SESSION_EXPIRY",
            );
          }

          await tx.recipientEntranceChallenge.update({
            where: { id: challenge.id },
            data: { sessionId: session.id },
          });

          return {
            sessionId: session.id,
            tokenId,
            userId: challenge.userId,
            email: challenge.recipientEmail,
            destination: challenge.destination,
            expiresAt: session.expiresAt,
          };
        }, null);
      },
    },
  };
}
