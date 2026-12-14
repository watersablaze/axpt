import { issuedStudioProfile04 } from "@/domains/institutions/french-ward/profileEdition04/studioPublication";
import { tovRevision04Available } from "@/domains/institutions/french-ward/tovStanding";
import { edition04 } from "@/domains/institutions/french-ward/profileEdition04/composition";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { currentRoomTov, tovResource } from "./releasedPublication";
import { createHash } from "node:crypto";
import type { Principal } from "@/domains/auth/types";
import { prisma } from "@/infrastructure/db/prisma";
import { decideInstitutionalAccessWithClient } from "@/domains/institutional-access/manageInstitutionalAccessWithClient";
import { revokeInstitutionalAccessWithClient } from "@/domains/institutional-access/consumeInstitutionalAccessWithClient";
import { atelierPrisma as db } from "../atelier/db";
import { serializable } from "../atelier/commands";
import { findStudioRoom, loadRoomEntries, veteransRoomInventory } from "./room";

const scope = "STUDIO_ROOM_VIEW" as const;
const resourceRef = (roomId: string) => "studio-room:" + roomId;
function expiry(days: number) {
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new Error("Access must be between one and thirty days");
  return new Date(Date.now() + days * 86_400_000);
}

type RoomGrant = {
  id: string; requestId: string; recipientUserId: string; recipientEmail: string;
  issuedAt: Date; expiresAt: Date; revokedAt: Date | null;
};

export function listRoomGrants(roomId: string) {
  return db.$queryRaw<RoomGrant[]>`
    SELECT id, "requestId", "recipientUserId", "recipientEmail", "issuedAt", "expiresAt", "revokedAt"
    FROM "InstitutionalAccessGrant" WHERE scope = 'STUDIO_ROOM_VIEW'::"InstitutionalAccessScope"
      AND "resourceReference" = ${resourceRef(roomId)} AND "resourceVersion" = 1
    ORDER BY "issuedAt" DESC, id
  `;
}

export async function establishRoomAccess(reference: string, actor: Principal, email: string, days: number) {
  const expiresAt = expiry(days);
  const room = await findStudioRoom(reference);
  const user = email && await prisma.user.findUnique({ where: { email }, select: { id: true, displayName: true, email: true } });
  if (!room || room.state === "CLOSED" || !user || user.email !== email) throw new Error("An existing exact recipient is required");
  const latest = (await listRoomGrants(room.roomId)).find(grant => grant.recipientUserId === user.id);
  if (latest && !latest.revokedAt && latest.expiresAt > new Date()) throw new Error("Active Room access already exists");
  const requestId = "studio-room-" + createHash("sha256").update(JSON.stringify([room.roomId, user.id, latest?.id])).digest("hex");
  await db.$transaction(async tx => {
    const [state] = await tx.$queryRaw<{ state: string }[]>`
      SELECT state FROM "StudioRoomManifest" WHERE "roomId" = ${room.roomId} FOR UPDATE
    `;
    if (!state || state.state !== room.state) throw new Error("Room changed");
    const inserted = await tx.$executeRaw`
      INSERT INTO "InstitutionalAccessRequest" (id, "requesterName", "requesterEmail", "institutionalAffiliation",
        "requesterCapacity", purpose, scope, "resourceReference", "resourceVersion", "updatedAt")
      VALUES (${requestId}, ${user.displayName || email}, ${email}, ${room.audienceLabel},
        'Designated reviewer', 'Studio Room review', 'STUDIO_ROOM_VIEW'::"InstitutionalAccessScope",
        ${resourceRef(room.roomId)}, 1, now())
      ON CONFLICT (id) DO NOTHING
    `;
    if (inserted) await tx.institutionalAccessEvent.create({ data: {
      requestId, type: "REQUESTED", actorUserId: actor.userId,
    } });
  }, serializable);
  await decideInstitutionalAccessWithClient({
    client: prisma, actor, requestId, decision: "APPROVED", recipientUserId: user.id, expiresAt,
    reason: "Establish independent Studio Room review access",
    expectedResource: { scope, resourceReference: resourceRef(room.roomId), resourceVersion: 1 },
  });
}

export async function openReviewRoom(reference: string) {
  const room = await findStudioRoom(reference);
  if (!room || room.state !== "DRAFT" || !room.receptionVersionId) throw new Error("Draft Room with issued reception required");
  const entries = await loadRoomEntries(room.roomId);
  const pins = JSON.stringify(entries);
  if (reference === "FW-SR-VT-001" && entries.length !== veteransRoomInventory.length) {
    throw new Error("All twelve inventory positions must be pinned");
  }
  const active = (await listRoomGrants(room.roomId)).filter(grant => !grant.revokedAt && grant.expiresAt > new Date());
  if (!active.length) {
    throw new Error("Designated reviewer access is required");
  }
  await db.$transaction(async tx => {
    const [current] = await tx.$queryRaw<{ state: string; receptionVersionId: string | null }[]>`
      SELECT state, "receptionVersionId" FROM "StudioRoomManifest" WHERE "roomId" = ${room.roomId} FOR UPDATE
    `;
    if (current?.state !== "DRAFT" || current.receptionVersionId !== room.receptionVersionId ||
      JSON.stringify(await loadRoomEntries(room.roomId, tx)) !== pins) throw new Error("Room changed");
    if (reference === "FW-SR-VT-001") {
      const publication = await issuedStudioProfile04(tx);
      const pin = entries.find(entry => entry.position === 2)?.publication;
      const tov = entries.find(entry => entry.position === 7)?.publication;
      if (!publication || pin?.kind !== "profile-edition" || pin.revisionDigest !== publication.digest ||
          tov?.kind !== "tov-revision" || tov.revisionDigest !== currentRoomTov()?.publicationHash ||
          !await tovRevision04Available(tx)) throw new Error("Exact issued Veterans Trust publications required");
      const designated = await tx.$queryRaw<RoomGrant[]>`
        SELECT g."recipientUserId", g."recipientEmail" FROM "InstitutionalAccessGrant" g
        JOIN "InstitutionalAccessRequest" r ON r.id = g."requestId" AND r.status = 'APPROVED'
        JOIN "User" u ON u.id = g."recipientUserId" AND u.email = g."recipientEmail"
        WHERE g.scope = 'STUDIO_ROOM_VIEW'::"InstitutionalAccessScope"
          AND g."resourceReference" = ${resourceRef(room.roomId)} AND g."resourceVersion" = 1
          AND g."issuedAt" <= now() AND g."expiresAt" > now() AND g."revokedAt" IS NULL
      `;
      const eligible = await Promise.all(designated.map(grant => resolveInstitutionalAccessWithClient({
        client: tx, identity: { userId: grant.recipientUserId, email: grant.recipientEmail }, ...edition04.resource, action: "VIEW",
      })));
      if (!eligible.some(access => access.allowed)) throw new Error("Independent Edition 04 recipient grant required");
    }
    await tx.$executeRaw`
      UPDATE "StudioRoomManifest" SET state = 'OPEN'  WHERE "roomId" = ${room.roomId}
    `;
  }, serializable);
}

export async function changeRoomAccess(reference: string, id: string, actor: Principal, action: "renew" | "revoke", input: string) {
  const room = await findStudioRoom(reference);
  const grant = room && (await listRoomGrants(room.roomId)).find(item => item.id === id);
  if (!room || !grant) throw new Error("Exact Room grant required");
  if (action === "revoke") {
    if (!input || input.length > 500) throw new Error("Revocation reason required");
    await revokeInstitutionalAccessWithClient({ client: prisma, actor, grantId: id, reason: input, expectedScope: scope });
    return;
  }
  const expiresAt = expiry(Number(input));
  await db.$transaction(async tx => {
    const changed = await tx.$executeRaw`
      UPDATE "InstitutionalAccessGrant" AS g SET "expiresAt" = ${expiresAt}
      WHERE id = ${id} AND scope = 'STUDIO_ROOM_VIEW'::"InstitutionalAccessScope" AND "resourceReference" = ${resourceRef(room.roomId)}
        AND "resourceVersion" = 1 AND "expiresAt" = ${grant.expiresAt} AND "expiresAt" > now()
        AND "expiresAt" < ${expiresAt} AND "revokedAt" IS NULL
        AND EXISTS (SELECT 1 FROM "InstitutionalAccessRequest" r WHERE r.id = g."requestId" AND r.status = 'APPROVED')
    `;
    if (changed !== 1) throw new Error("Only active Room access can be extended");
    await tx.institutionalAccessEvent.create({ data: {
      requestId: grant.requestId, grantId: id, type: "GRANTED", actorUserId: actor.userId,
      reason: "Studio Room review access renewed",
      metadata: { previousExpiry: grant.expiresAt.toISOString(), expiresAt: expiresAt.toISOString() },
    } });
  }, serializable);
}


export async function closeReviewRoom(reference: string) {
  const room = await findStudioRoom(reference);
  if (!room || room.state !== "OPEN") throw new Error("Open Room required");
  const changed = await db.$executeRaw`
    UPDATE "StudioRoomManifest" SET state = 'CLOSED' WHERE "roomId" = ${room.roomId} AND state = 'OPEN'
  `;
  if (changed !== 1) throw new Error("Room changed");
}


export async function establishTovAccess(actor: Principal, email: string, days: number) {
  const expiresAt = expiry(days);
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, displayName: true, email: true } });
  if (!await tovRevision04Available() || !currentRoomTov() || !user || user.email !== email) throw new Error("Exact TOV revision and existing reviewer required");
  const latest = await prisma.institutionalAccessGrant.findFirst({
    where: { ...tovResource, recipientUserId: user.id }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
  });
  if (latest && !latest.revokedAt && latest.expiresAt > new Date()) throw new Error("Active TOV revision access already exists");
  const id = "tov-04-" + createHash("sha256").update(JSON.stringify([user.id, latest?.id])).digest("hex");
  await prisma.institutionalAccessRequest.upsert({
    where: { id }, update: {},
    create: {
      id, ...tovResource, requesterEmail: email, requesterName: user.displayName || email,
      institutionalAffiliation: "Institutional reviewer", requesterCapacity: "Designated reviewer",
      purpose: "Exact Transaction Overview revision 04 review",
      events: { create: { type: "REQUESTED", actorUserId: actor.userId } },
    },
  });
  await decideInstitutionalAccessWithClient({
    client: prisma, actor, requestId: id, decision: "APPROVED", recipientUserId: user.id, expiresAt,
    reason: "Independent institutional access to Transaction Overview revision 04", expectedResource: tovResource,
  });
}
