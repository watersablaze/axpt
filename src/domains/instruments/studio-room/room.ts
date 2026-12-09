import { listEditionArtifacts } from "./artifactBindings";
import { resolveRoomRelease } from "./releasedPublication";
import type { Principal } from "@/domains/auth/types";
import { createOperationalRoomInTransaction } from "@/domains/communications/operational-rooms/createOperationalRoomWithClient";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { atelierPrisma as db } from "../atelier/db";
import { editionResource, getEdition, isIssued, serializable } from "../atelier/commands";
import { atelierRecipient } from "../atelier/paths";
import { prisma } from "@/infrastructure/db/prisma";
import { projectRoomLibrary, type RoomLibraryEntry } from "./projectRoomLibrary";

export const roomReference = /^[A-Z0-9][A-Z0-9-]{2,79}$/;
export const veteransRoomInventory = [
  "FW-VT-IR-001", "FW-PROFILE-2026-001", "BAF-SAI-2026-001", "FW-BAF-TRUST-2026-001",
  "FW-BAF-RESELLER-2026-001", "FW-BAF-SCREENING-2026-001", "FW-TOV-2026-001", "FW-SCO-2026-001",
  "FW-MALI-CAF-001", "FW-MALI-DVR-001", "FW-MALI-RF-001", "FW-MALI-POP-001",
] as const;
const veteransRoom = "FW-SR-VT-001";
const releasedPositions = new Set([2, 3, 4, 5, 6, 7]);
const veteransArtifacts: Readonly<Record<string, readonly string[]>> = {
  "FW-MALI-DVR-001": [
    "384e970ae780f3ff4b55a3977e89848697e33fb6a13fcfbb6d6fa3054c62f737",
    "a74d117c5afea006032ef7ef4323487ed7d3c74ce998b24986420801d968cdef",
    "4364cf08edd7ab86e86a9654b851799a353b1ef6bb95df3cec7cdf0c6f40f2de",
    "e2e251377c56ca52a0aafc095c674109ef4e550ca8c7065122fda9ca06d0bf09",
  ],
  "FW-MALI-RF-001": ["47956613d97bb76cc708079c4b3e970eaa0e668196a43878a48290a981dc7bbb"],
  "FW-MALI-POP-001": [
    "2ac615cd4de1ffd5d38fc67eff38243e90961b0711b36b36dee159947c839325",
    "4539e95f6b36f4e4898d5b819a68d0713b56678b9cc066558c1928e163f3d52a",
  ],
};
export const roomPath = (reference: string) => "/studio-room/" + reference;

export type StudioRoom = {
  roomId: string; reference: string; title: string; purpose: string; originLabel: string;
  audienceLabel: string; state: string; receptionVersionId: string | null;
};

export async function findStudioRoom(reference: string) {
  if (!roomReference.test(reference)) return null;
  const [room] = await db.$queryRaw<StudioRoom[]>`
    SELECT m.*, c.title FROM "StudioRoomManifest" m
    JOIN "CommunicationOperationalRoom" r ON r.id = m."roomId"
    JOIN "CommunicationConversation" c ON c.id = r."conversationId"
    WHERE m.reference = ${reference}
  `;
  return room ?? null;
}

export async function establishStudioRoom(actor: Principal, input: {
  reference: string; title: string; purpose: string; origin: string; audience: string;
}) {
  if (!roomReference.test(input.reference) || !input.title || input.title.length > 200 ||
      !input.purpose || input.purpose.length > 4000 || !input.origin || input.origin.length > 191 ||
      !input.audience || input.audience.length > 191) throw new Error("Invalid Room particulars");
  return db.$transaction(async tx => {
    const { room } = await createOperationalRoomInTransaction({
      tx, principal: actor, clientRoomId: "studio-room:" + input.reference,
      title: input.title, roomClass: "GENERAL_OPERATIONS", memberUserIds: [],
    });
    await tx.$executeRaw`
      INSERT INTO "StudioRoomManifest" ("roomId", reference, purpose, "originLabel", "audienceLabel")
      VALUES (${room.id}, ${input.reference}, ${input.purpose}, ${input.origin}, ${input.audience})
      ON CONFLICT ("roomId") DO NOTHING
    `;
    const [same] = await tx.$queryRaw<{ reference: string }[]>`
      SELECT reference FROM "StudioRoomManifest" WHERE "roomId" = ${room.id}
        AND reference = ${input.reference} AND purpose = ${input.purpose}
        AND "originLabel" = ${input.origin} AND "audienceLabel" = ${input.audience}
    `;
    if (!same) throw new Error("Room particulars changed");
  }, serializable);
}

export async function loadRoomEntries(roomId: string, reader: Pick<typeof db, "$queryRaw"> = db): Promise<RoomLibraryEntry[]> {
  const rows = await reader.$queryRaw<{ position: number; versionId: string | null; releaseId: string | null; revisionDigest: string | null }[]>`
    SELECT position, "versionId", "releaseId", "revisionDigest"
    FROM "StudioRoomPublication" WHERE "roomId" = ${roomId} ORDER BY position
  `;
  return rows.map(row => {
    if (row.versionId) return { position: row.position, publication: { kind: "instrument-edition", versionId: row.versionId } };
    if (!row.releaseId || !row.revisionDigest) throw new Error("Incomplete release pin");
    return { position: row.position, publication: { kind: "canonical-release", releaseId: row.releaseId, revisionDigest: row.revisionDigest } };
  });
}

export async function roomEdition(versionId: string, viewer?: Pick<Principal, "userId" | "email">) {
  const version = await db.instrumentVersion.findUnique({
    where: { id: versionId }, select: { instrumentId: true, number: true, status: true },
  });
  if (!version || version.status !== "ISSUED") return null;
  if (viewer && !(await resolveInstitutionalAccessWithClient({
    client: prisma, identity: viewer, ...editionResource(version.instrumentId, version.number), action: "VIEW",
  })).allowed) return null;
  const edition = await getEdition(db, version.instrumentId, version.number);
  if (!edition || !isIssued(edition)) return null;
  return edition;
}

export async function hasRoomGrant(room: StudioRoom, viewer: Pick<Principal, "userId" | "email">) {
  if (room.state !== "OPEN" || !viewer.userId || !viewer.email) return false;
  const email = viewer.email.trim().toLowerCase();
  const [match] = await db.$queryRaw<{ allowed: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM "InstitutionalAccessGrant" g
      JOIN "InstitutionalAccessRequest" r ON r.id = g."requestId"
      JOIN "User" u ON u.id = g."recipientUserId"
      WHERE g.scope = 'STUDIO_ROOM_VIEW'::"InstitutionalAccessScope"
        AND g."resourceReference" = ${"studio-room:" + room.roomId} AND g."resourceVersion" = 1
        AND g."recipientUserId" = ${viewer.userId} AND g."recipientEmail" = ${email}
        AND u.email = ${email} AND g."issuedAt" <= now() AND g."expiresAt" > now() AND g."revokedAt" IS NULL
        AND r.status = 'APPROVED' AND r.scope = g.scope AND r."resourceReference" = g."resourceReference"
        AND r."resourceVersion" = g."resourceVersion" AND r."requesterEmail" = ${email}
    ) AS allowed
  `;
  return Boolean(match?.allowed);
}

export async function roomLibrary(room: StudioRoom, viewer?: Pick<Principal, "userId" | "email">, administratorPreview = false) {
  return projectRoomLibrary(
    async () => (!viewer || administratorPreview || await hasRoomGrant(room, viewer)) ? { viewer } : null,
    () => loadRoomEntries(room.roomId),
    async (pin, context) => {
      if (pin.kind === "canonical-release") return context.viewer
        ? resolveRoomRelease(pin.releaseId, pin.revisionDigest, context.viewer) : null;
      const edition = await roomEdition(pin.versionId, context.viewer);
      return edition && { title: edition.instrument.title, reference: edition.instrument.reference,
        edition: String(edition.version.number), readerPath: atelierRecipient(edition.instrument.id, edition.version.number) };
    },
  );
}

export async function addRoomEdition(reference: string, versionId: string, position: number) {
  const room = await findStudioRoom(reference);
  if (!room || room.state !== "DRAFT" || !Number.isSafeInteger(position) || position < 1) {
    throw new Error("Draft Room and valid position required");
  }
  const edition = await roomEdition(versionId);
  if (!edition) throw new Error("Issued edition required");
  if (reference === veteransRoom && (releasedPositions.has(position) ||
      edition.instrument.reference !== veteransRoomInventory[position - 1] || edition.version.number !== 1)) {
    throw new Error("Edition does not match the Veterans Trust inventory");
  }
  const expected = reference === veteransRoom ? veteransArtifacts[edition.instrument.reference] : undefined;
  if (expected) {
    const files = await listEditionArtifacts(db, edition.version.id);
    if (files.length !== expected.length || !files.every(file => expected.includes(file.sha256) &&
      file.sealedAt?.getTime() === edition.version.issuedAt?.getTime())) {
      throw new Error("Sealed files do not match the Veterans Trust inventory");
    }
  }
  await db.$transaction(async tx => {
    const [current] = await tx.$queryRaw<{ state: string }[]>`
      SELECT state FROM "StudioRoomManifest" WHERE "roomId" = ${room.roomId} FOR UPDATE
    `;
    if (current?.state !== "DRAFT") throw new Error("Room changed");
    await tx.$executeRaw`
      INSERT INTO "StudioRoomPublication" (id, "roomId", position, "versionId")
      VALUES (${crypto.randomUUID()}, ${room.roomId}, ${position}, ${versionId})
      ON CONFLICT ("roomId", position) DO UPDATE SET "versionId" = EXCLUDED."versionId",
        "releaseId" = NULL, "revisionDigest" = NULL
    `;
    if (position === 1) await tx.$executeRaw`
      UPDATE "StudioRoomManifest" SET "receptionVersionId" = ${versionId} WHERE "roomId" = ${room.roomId}
    `;
  }, serializable);
}

export async function addRoomRelease(reference: string, releaseId: string, revisionDigest: string, position: number) {
  const room = await findStudioRoom(reference);
  if (!room || room.state !== "DRAFT" || !/^[a-z0-9]{20,32}$/.test(releaseId) ||
      !/^[a-f0-9]{64}$/.test(revisionDigest) || !Number.isSafeInteger(position) || position < 2) {
    throw new Error("Draft Room and exact release pin required");
  }
  await db.$transaction(async tx => {
    const [current] = await tx.$queryRaw<{ state: string }[]>`
      SELECT state FROM "StudioRoomManifest" WHERE "roomId" = ${room.roomId} FOR UPDATE
    `;
    if (current?.state !== "DRAFT") throw new Error("Room changed");
    const release = await tx.commercialUtilityPackResourceRelease.findFirst({
      where: { id: releaseId, state: "RELEASED", canView: true },
      select: { resourceId: true, resourceType: true },
    });
    if (!release) throw new Error("Released resource required");
    const source = release.resourceType === "INSTITUTIONAL_INSTRUMENT"
      ? await tx.institutionalInstrument.findUnique({ where: { id: release.resourceId }, select: { reference: true } }) : null;
    if (reference === veteransRoom && (!releasedPositions.has(position) ||
        (source?.reference ?? release.resourceId) !== veteransRoomInventory[position - 1])) {
      throw new Error("Release does not match the Veterans Trust inventory");
    }
    await tx.$executeRaw`
      INSERT INTO "StudioRoomPublication" (id, "roomId", position, "releaseId", "revisionDigest")
      VALUES (${crypto.randomUUID()}, ${room.roomId}, ${position}, ${releaseId}, ${revisionDigest})
      ON CONFLICT ("roomId", position) DO UPDATE SET "versionId" = NULL,
        "releaseId" = EXCLUDED."releaseId", "revisionDigest" = EXCLUDED."revisionDigest"
    `;
  }, serializable);
}
