
import {
  KOMAAS_PERSONAL_DESTINATION,
  resolveKomaasPersonalFoundationAuthority,
  matchesPersonalFoundationReference,
} from "./komaasPersonalFoundationAuthority";

import {
  confirmAdministrativeIssuanceAuthority,
  type AdministrativeIssuanceAuthority,
} from "./administrativeIssuanceAuthority";

import { randomUUID } from "node:crypto";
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

type RecipientAuthorityInput = {
  userId: string;
  email: string;
  destination: string;
  now: Date;
};

/*
 * Must independently establish current recipient authority
 * for the exact destination and reject elevated audiences.
 *
 * Must use the supplied transaction client.
 * No default permissive resolver is provided.
 */
export type RecipientAuthorityResolver = (
  tx: Tx,
  input: RecipientAuthorityInput,
) => Promise<boolean>;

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

async function transaction<T>(
  operation: (tx: Tx) => Promise<T>,
  conflictFallback: T,
  retryRawSerialization = false,
  freshSnapshotAfterRecipientLock = false,
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel:
          freshSnapshotAfterRecipientLock
            ? Prisma.TransactionIsolationLevel.ReadCommitted
            : Prisma.TransactionIsolationLevel.Serializable,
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
            retryRawSerialization &&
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

export function createRecipientEntranceAdapters(
  resolveAuthority: RecipientAuthorityResolver,
  metadata: {
    ip?: string | null;
    userAgent?: string | null;
  } = {},
  personalFoundationOnly = false,
  administrativeAuthority?: AdministrativeIssuanceAuthority,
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

          const allowed = await resolveAuthority(tx, {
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

          const now = new Date();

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

          if (!await resolveAuthority(tx, {
            userId: input.userId,
            email: input.recipientEmail,
            destination: input.destination,
            now,
          })) {
            return false;
          }

          const foundation = personalFoundationOnly
            ? await resolveKomaasPersonalFoundationAuthority(tx, {
                userId: input.userId,
                email: input.recipientEmail,
                destination: input.destination,
                now,
              })
            : null;

          if (personalFoundationOnly && !foundation) {
            return false;
          }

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

          if (administrativeAuthority) {
            if (!personalFoundationOnly) return false;

            if (!await confirmAdministrativeIssuanceAuthority(
              tx,
              administrativeAuthority,
            )) {
              return false;
            }
          }

          await tx.recipientEntranceChallenge.updateMany({
            where: {
              userId: input.userId,
              destination: input.destination,
              consumedAt: null,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });

          await tx.recipientEntranceChallenge.create({
            data: {
              ...input,
              ...(foundation ? {
                foundationalInvitationId:
                  foundation.invitationId,
                foundationalAgreementSha256:
                  foundation.agreementSha256,
              } : {}),
              issuedAt: now,
              expiresAt: input.expiresAt,
            },
          });

          return true;
        }, false, Boolean(administrativeAuthority));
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

          const now = new Date();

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

          if (!await resolveAuthority(tx, {
            userId: challenge.userId,
            email: challenge.recipientEmail,
            destination: challenge.destination,
            now,
          })) {
            return null;
          }

          if (personalFoundationOnly) {
            const foundation =
              await resolveKomaasPersonalFoundationAuthority(tx, {
                userId: challenge.userId,
                email: challenge.recipientEmail,
                destination: challenge.destination,
                now,
              });

            if (!matchesPersonalFoundationReference(
              foundation,
              {
                invitationId:
                  challenge.foundationalInvitationId ?? "",
                agreementSha256:
                  challenge.foundationalAgreementSha256 ?? "",
              },
            )) return null;
          } else if (
            challenge.foundationalInvitationId !== null ||
            challenge.foundationalAgreementSha256 !== null
          ) {
            return null;
          }

          const consumed =
            await tx.recipientEntranceChallenge.updateMany({
              where: {
                id: challenge.id,
                credentialHash: input.credentialHash,
                policy: RECIPIENT_ENTRANCE_POLICY,
                userId: input.expectedUserId,
                recipientEmail: input.expectedEmail,
                destination: input.expectedDestination,
                foundationalInvitationId:
                  challenge.foundationalInvitationId,
                foundationalAgreementSha256:
                  challenge.foundationalAgreementSha256,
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
        }, null, true, personalFoundationOnly);
      },
    },
  };
}

/**
 * Confined server-side adapter construction.
 * No conventional principal or commercial authority.
 */
export function createKomaasPersonalEntranceAdapters(
  metadata: {
    ip?: string | null;
    userAgent?: string | null;
  } = {},
  administrativeAuthority?: AdministrativeIssuanceAuthority,
) {
  return createRecipientEntranceAdapters(
    async (tx, input) =>
      input.destination === KOMAAS_PERSONAL_DESTINATION &&
      Boolean(
        await resolveKomaasPersonalFoundationAuthority(tx, input)
      ),
    metadata,
    true,
    administrativeAuthority,
  );
}
