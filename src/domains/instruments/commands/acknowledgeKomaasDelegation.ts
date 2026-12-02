import type { Prisma } from "@axpt/source-authority-join";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { getSessionFromCookie } from "@/lib/auth/session";
import { INDIVIDUAL_DELEGATION_ACCEPTANCE_V1 as ENTRY } from "../access/individualDelegationAcceptanceContract";
import {
  KOMAAS_DELEGATION_ACKNOWLEDGEMENT,
  matchKomaasDelegationAcknowledgement,
} from "../access/matchKomaasDelegationAcknowledgement";
import { resolveIndividualDelegationAcceptanceWithClient } from "../access/resolveIndividualDelegationAcceptanceWithClient";

export async function acknowledgeKomaasDelegation(delegatedAuthorityId: string) {
  if (!delegatedAuthorityId || delegatedAuthorityId.trim() !== delegatedAuthorityId) {
    throw new Error("INVALID_DELEGATION");
  }

  const principal = await getPrincipal();
  if (!principal?.sessionId) throw new Error("CHAMBER_SESSION_REQUIRED");

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const authorities = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "InstrumentAuthority"
      WHERE "id" = ${delegatedAuthorityId}
      FOR UPDATE
    `;
    if (authorities.length !== 1) throw new Error("CHAMBER_DELEGATION_UNAVAILABLE");

    const acceptances = await tx.$queryRaw<Array<{ issuedAt: Date }>>`
      SELECT "issuedAt"
      FROM "InstrumentDelegationAcceptance"
      WHERE "delegatedAuthorityId" = ${delegatedAuthorityId}
      FOR UPDATE
    `;
    if (acceptances.length !== 1) throw new Error("CHAMBER_DELEGATION_UNAVAILABLE");

    const session = await getSessionFromCookie();
    if (
      !session?.persistedSessionId ||
      session.persistedSessionId !== principal.sessionId ||
      session.userId !== principal.userId
    ) throw new Error("CHAMBER_SESSION_REQUIRED");

    const now = new Date();
    const acceptance = await resolveIndividualDelegationAcceptanceWithClient({
      client: tx,
      delegatedAuthorityId,
      recipientUserId: principal.userId,
      authorityKey: ENTRY.authorityKey,
      now,
    });
    if (!acceptance.allowed) throw new Error(acceptance.reason);

    const contract = KOMAAS_DELEGATION_ACKNOWLEDGEMENT;
    const stream = {
      streamType: contract.streamType,
      streamId: delegatedAuthorityId,
      eventType: contract.eventType,
    };
    const existing = await tx.domainEvent.findMany({ where: stream, take: 2 });
    if (existing.length) {
      const matches = matchKomaasDelegationAcknowledgement(existing, {
        id: delegatedAuthorityId,
        recipientUserId: principal.userId,
        issuedAt: acceptances[0].issuedAt,
      }, now);
      if (!matches) throw new Error("CHAMBER_ACKNOWLEDGEMENT_CONFLICT");
      return { id: existing[0].id, created: false };
    }

    const event = await tx.domainEvent.create({
      data: {
        ...stream,
        eventVersion: contract.eventVersion,
        payload: { recipientUserId: principal.userId },
        metadata: {
          actorUserId: principal.userId,
          sessionId: session.persistedSessionId,
        },
        occurredAt: now,
      },
      select: { id: true },
    });
    return { id: event.id, created: true };
  }, { isolationLevel: "ReadCommitted" });
}
