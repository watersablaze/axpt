import "server-only";
import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { prisma } from "@/infrastructure/db/prisma";
import type { Prisma } from "@axpt/source-authority-join";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { getSessionFromCookie } from "@/lib/auth/session";
import { canCoordinateRoyalIntroductions } from "./komaasRoyalIntroductions";
import { KOMAAS_FOUNDATIONAL } from "./komaasFoundationalParticipation";
import {
  parseContributionText,
  type RelationshipContribution,
} from "./komaasRelationshipContributionContract";

const streamType = "KOMAAS_RELATIONSHIP_CONTRIBUTION";
const eventType = "KOMAAS_RELATIONSHIP_CONTRIBUTION_RECORDED";
const capacity = "Recognized Komaas coordinator";

async function actor() {
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal ||
      session.userId !== principal.userId ||
      session.persistedSessionId !== principal.sessionId) notFound();
  return {
    userId: principal.userId,
    email: principal.email,
    sessionId: session.persistedSessionId,
    name: principal.displayName?.trim() || principal.email,
  };
}

type Actor = Awaited<ReturnType<typeof actor>>;

async function scope(tx: Prisma.TransactionClient, user: Actor) {
  const now = new Date();
  const active = await tx.session.findFirst({
    where: {
      id: user.sessionId, userId: user.userId,
      status: "active", startedAt: { lte: now },
      endedAt: null, invalidatedAt: null,
      expiresAt: { gt: now },
    },
    select: { id: true },
  });
  if (!active ||
      !await canCoordinateRoyalIntroductions(tx, user.userId, user.email))
    notFound();

  const reference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE;
  if (!reference || reference.trim() !== reference) notFound();

  const binding = await tx.institutionalCoordinationBinding.findFirst({
    where: {
      reference,
      representativeUserId: user.userId,
      state: "ACTIVE", effectiveAt: { lte: now }, revokedAt: null,
      instrument: { is: {
        reference: KOMAAS_FOUNDATIONAL.reference,
        kind: "COOPERATION_FRAMEWORK",
        status: { in: ["EXECUTED", "ACTIVE"] },
      }},
      authority: { is: {
        authorityClass: { not: "PROHIBITED" },
        effectiveAt: { lte: now }, revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      }},
    },
    select: { id: true, instrumentId: true },
  });
  if (!binding) return null;

  const members = await tx.institutionalCoordinationMember.findMany({
    where: {
      bindingId: binding.id, instrumentId: binding.instrumentId,
      state: "ACTIVE", effectiveAt: { lte: now }, revokedAt: null,
      institutionParty: { is: { instrumentId: binding.instrumentId }},
    },
    select: { id: true },
  });

  return { binding, members };
}

const streamId = (bindingId: string, memberId: string) =>
  bindingId + ":" + memberId;

export async function readRelationshipContributions() {
  const user = await actor();
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const authorized = await scope(tx, user);
    const records: Record<string, RelationshipContribution[]> = {};
    if (!authorized) return records;
    const streams = new Map(authorized.members.map(member =>
      [streamId(authorized.binding.id, member.id), member.id]));
    if (!streams.size) return records;

    const rows = [];
    for (const relationshipStream of streams.keys()) {
      rows.push(...await tx.domainEvent.findMany({
        where: { streamType, eventType, streamId: relationshipStream },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        take: 50,
        select: {
          id: true, streamId: true, payload: true, occurredAt: true,
        },
      }));
    }

    for (const row of rows) {
      const memberId = streams.get(row.streamId);
      const value = row.payload;
      if (!memberId || !value || typeof value !== "object" ||
          Array.isArray(value) ||
          typeof value.authorName !== "string" ||
          value.capacity !== capacity ||
          typeof value.text !== "string") continue;
      (records[memberId] ??= []).push({
        id: row.id,
        authorName: value.authorName,
        capacity,
        text: value.text,
        occurredAt: row.occurredAt.toISOString(),
      });
    }
    return records;
  }, { isolationLevel: "Serializable" });
}

export async function appendRelationshipContribution(
  memberId: string, raw: string, requestId: string,
) {
  if (typeof memberId !== "string" || !memberId ||
      memberId.length > 150) notFound();
  if (typeof requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId))
    throw Error("RELATIONSHIP_CONTRIBUTION_REQUEST_INVALID");
  const text = parseContributionText(raw);
  const user = await actor();

  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User"
      WHERE "id"=${user.userId} AND "email"=${user.email}
      FOR UPDATE`;
    if (locked.length !== 1) notFound();

    const authorized = await scope(tx, user);
    if (!authorized ||
        !authorized.members.some(member => member.id === memberId))
      notFound();

    await tx.$queryRaw`
      SELECT "id" FROM "InstitutionalCoordinationBinding"
      WHERE "id"=${authorized.binding.id} FOR UPDATE`;
    await tx.$queryRaw`
      SELECT "id" FROM "InstitutionalCoordinationMember"
      WHERE "id"=${memberId} FOR UPDATE`;

    const confirmed = await scope(tx, user);
    if (!confirmed ||
        confirmed.binding.id !== authorized.binding.id ||
        !confirmed.members.some(member => member.id === memberId))
      notFound();

    const relationshipStream = streamId(confirmed.binding.id, memberId);
    const id = "krc-" + createHash("sha256").update(JSON.stringify([
      streamType, relationshipStream, user.userId, requestId,
    ])).digest("hex");

    const existing = await tx.domainEvent.findUnique({
      where: { id },
      select: {
        streamType: true, streamId: true, eventType: true,
        payload: true, metadata: true,
      },
    });

    if (existing) {
      const payload = existing.payload;
      const metadata = existing.metadata;
      if (existing.streamType !== streamType ||
          existing.streamId !== relationshipStream ||
          existing.eventType !== eventType ||
          !payload || typeof payload !== "object" ||
          Array.isArray(payload) || payload.text !== text ||
          !metadata || typeof metadata !== "object" ||
          Array.isArray(metadata) ||
          metadata.actorUserId !== user.userId ||
          metadata.requestId !== requestId)
        throw Error("RELATIONSHIP_CONTRIBUTION_RETRY_CONFLICT");
      return;
    }

    const now = new Date();
    await tx.domainEvent.create({
      data: {
        id,
        streamType,
        streamId: streamId(confirmed.binding.id, memberId),
        eventType, eventVersion: 1,
        payload: { text, authorName: user.name, capacity },
        metadata: {
          actorUserId: user.userId,
          bindingId: confirmed.binding.id,
          memberId,
          requestId,
        },
        occurredAt: now, processedAt: now,
      },
    });
  }, { isolationLevel: "Serializable" });
}
