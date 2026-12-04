import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { KOMAAS_FOUNDATIONAL, resolveKomaasFoundationalParticipation } from "./komaasFoundationalParticipation";
import {
  isRoyalIntroductionSlot, parseRoyalIntroduction, ROYAL_INTRODUCTION_SLOTS, KOMAAS_ROYAL_INTRODUCTION_STREAM,
  type RoyalIntroductionRecord, type RoyalIntroductionSlot, type RoyalIntroductionSave,
} from "./komaasRoyalIntroductionContract";

const streamType = KOMAAS_ROYAL_INTRODUCTION_STREAM;
const eventType = "KOMAAS_ROYAL_INTRODUCTION_SAVED";
type Client = Pick<PrismaClient, "domainEvent">;
const streamId = (slot: RoyalIntroductionSlot) => KOMAAS_FOUNDATIONAL.reference + ":" + slot;

export async function canCoordinateRoyalIntroductions(client: Client, userId: string, email: string) {
  const komana = KOMAAS_FOUNDATIONAL.recipients.komana;
  if (userId !== komana.id || email !== komana.email) return false;
  const admission = await resolveKomaasFoundationalParticipation({ client, userId, email });
  return admission.stage === "ACKNOWLEDGED";
}

async function latest(client: Client, slot: RoyalIntroductionSlot) {
  return client.domainEvent.findFirst({
    where: { streamType, streamId: streamId(slot), eventType },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: { id: true, occurredAt: true, payload: true },
  });
}

export async function readRoyalIntroductions(client: Client, userId: string, email: string) {
  if (!await canCoordinateRoyalIntroductions(client, userId, email)) throw Error("ROYAL_INTRODUCTION_DENIED");
  const records: Record<string, RoyalIntroductionRecord> = {};
  await Promise.all(ROYAL_INTRODUCTION_SLOTS.map(async slot => {
    const row = await latest(client, slot);
    if (row) records[slot] = {
      revision: row.id, updatedAt: row.occurredAt.toISOString(), details: parseRoyalIntroduction(row.payload),
    };
  }));
  return records;
}

export async function persistRoyalIntroduction(
  client: PrismaClient, actor: { userId: string; email: string; sessionId: string },
  input: Parameters<RoyalIntroductionSave>[0],
): Promise<RoyalIntroductionRecord> {
  const komana = KOMAAS_FOUNDATIONAL.recipients.komana;
  if (actor.userId !== komana.id || actor.email !== komana.email) throw Error("ROYAL_INTRODUCTION_DENIED");
  if (!input || !isRoyalIntroductionSlot(input.slot) ||
      (input.revision !== null && typeof input.revision !== "string")) throw Error("ROYAL_INTRODUCTION_INVALID");
  const { slot, revision } = input;
  const details = parseRoyalIntroduction(input.details);
  return client.$transaction(async (tx: import("@axpt/source-authority-join").Prisma.TransactionClient) => {
    // Foundational revocation and acknowledgment also serialize on this User row.
    const locked = await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "User" WHERE "id"=${actor.userId} AND "email"=${actor.email} FOR UPDATE`;
    const now = new Date();
    const active = await tx.session.findFirst({
      where: { id: actor.sessionId, userId: actor.userId, status: "active", startedAt: { lte: now },
        endedAt: null, invalidatedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (locked.length !== 1 || !active || !await canCoordinateRoyalIntroductions(tx, actor.userId, actor.email)) {
      throw Error("ROYAL_INTRODUCTION_DENIED");
    }
    const previous = await latest(tx, slot);
    if ((previous?.id ?? null) !== revision) throw Error("ROYAL_INTRODUCTION_STALE");
    const occurredAt = new Date(Math.max(now.getTime(), (previous?.occurredAt.getTime() ?? 0) + 1));
    const row = await tx.domainEvent.create({ data: {
      id: randomUUID(), streamType, streamId: streamId(slot), eventType, occurredAt,
      payload: details, processedAt: occurredAt,
      metadata: { actorUserId: actor.userId, previousRevision: revision },
    }, select: { id: true, occurredAt: true } });
    return { revision: row.id, updatedAt: row.occurredAt.toISOString(), details };
  }, { isolationLevel: "Serializable" });
}
