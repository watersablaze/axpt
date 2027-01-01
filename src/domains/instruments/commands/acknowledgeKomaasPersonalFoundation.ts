import "server-only";

import type { Prisma as FoundationPrisma } from "@axpt/source-authority-join";
type FoundationTransactionClient = FoundationPrisma.TransactionClient;

import { prisma } from "@/infrastructure/db/prisma";

import {
  readKomaasPersonalRecipientSession,
} from "@/domains/auth/recipientEntrance/recipientSessionReader";

import {
  RECIPIENT_ENTRANCE_POLICY,
} from "@/domains/auth/recipientEntrance/credential";

import {
  KOMAAS_PERSONAL_DESTINATION,
  matchesPersonalFoundationReference,
  resolveKomaasPersonalFoundationAuthority,
} from "@/domains/auth/recipientEntrance/komaasPersonalFoundationAuthority";

import {
  KOMAAS_FOUNDATIONAL,
} from "../access/komaasFoundationalParticipation";

/**
 * Personal foundational acknowledgement only.
 * No LOE nomination acceptance or commercial delegation.
 */
export async function acknowledgeKomaasPersonalFoundation(
  displayedInvitationId: string,
  displayedAgreementSha256: string,
) {
  const displayed = {
    invitationId: displayedInvitationId,
    agreementSha256: displayedAgreementSha256,
  };

  const reception =
    await readKomaasPersonalRecipientSession();

  if (
    !reception ||
    !reception.foundation ||
    !matchesPersonalFoundationReference(
      reception.foundation,
      displayed,
    )
  ) {
    throw Error("FOUNDATIONAL_ORIENTATION_STALE");
  }

  return prisma.$transaction(async (tx: FoundationTransactionClient) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM "User"
      WHERE id = ${reception.userId}
        AND email = ${reception.email}
      FOR UPDATE
    `;

    if (locked.length !== 1) {
      throw Error("FOUNDATIONAL_IDENTITY_INVALID");
    }

    const now = new Date();

    const session = await tx.session.findFirst({
      where: {
        id: reception.sessionId,
        userId: reception.userId,
        authenticationMethod: "RECIPIENT_EMAIL_LINK",
        status: "active",
        endedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
        recipientEntranceChallenge: {
          is: {
            policy: RECIPIENT_ENTRANCE_POLICY,
            userId: reception.userId,
            recipientEmail: reception.email,
            destination: KOMAAS_PERSONAL_DESTINATION,
            sessionId: reception.sessionId,
            consumedAt: { not: null, lte: now },
            revokedAt: null,
            foundationalInvitationId:
              displayed.invitationId,
            foundationalAgreementSha256:
              displayed.agreementSha256,
          },
        },
      },
      select: { id: true },
    });

    if (!session) {
      throw Error("FOUNDATIONAL_SESSION_INVALID");
    }

    const standing =
      await resolveKomaasPersonalFoundationAuthority(tx, {
        userId: reception.userId,
        email: reception.email,
        destination: KOMAAS_PERSONAL_DESTINATION,
        now,
      });

    if (
      !standing ||
      !matchesPersonalFoundationReference(
        standing,
        displayed,
      )
    ) {
      throw Error("FOUNDATIONAL_ORIENTATION_STALE");
    }

    if (standing.stage === "ACKNOWLEDGED") {
      return {
        created: false,
        invitationId: standing.invitationId,
      };
    }

    const event = await tx.domainEvent.create({
      data: {
        streamType: KOMAAS_FOUNDATIONAL.streamType,
        streamId: standing.invitationId,
        eventType: KOMAAS_FOUNDATIONAL.acknowledged,
        eventVersion: 1,
        occurredAt: now,
        payload: {
          userId: reception.userId,
          invitationId: standing.invitationId,
          agreementSha256: standing.agreementSha256,
          consent: "FOUNDATIONAL_WORKSPACE_ONLY",
        },
        metadata: {
          actorUserId: reception.userId,
          sessionId: reception.sessionId,
          source: "komaas.foundational-orientation",
        },
      },
      select: { id: true },
    });

    return {
      created: true,
      id: event.id,
      invitationId: standing.invitationId,
    };
  }, {
    isolationLevel: "Serializable",
    timeout: 15000,
  });
}
