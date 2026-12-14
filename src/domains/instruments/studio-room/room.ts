import { issuedStudioProfile04 } from "@/domains/institutions/french-ward/profileEdition04/studioPublication";
import { tovRevision04Available } from "@/domains/institutions/french-ward/tovStanding";
import { listEditionArtifacts } from "./artifactBindings";
import { currentRoomProfile, currentRoomTov, readInstitutionalBafoula, resolveRoomProfile, resolveRoomProfile04, resolveRoomTov, roomProjectionDigest } from "./releasedPublication";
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
const profilePosition = 2;
const veteransPdfDigests: Readonly<Record<string, string>> = {
  "FW-BAF-TRUST-2026-001": "c3bd9ee3eb60a3ce049b780eba8f55492ae4cf92e71597b9e74775271a415089",
  "FW-BAF-RESELLER-2026-001": "3f3021ae8e6af6052a18a9579ae5e54948f1a1af4a2ceec68d3e7378f90077eb",
  "FW-BAF-SCREENING-2026-001": "32a74838e3e4ce9a1f8dd888f6285ca03b103ddc8e4ec38b82843f94171f2a7a",
};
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
  const rows = await reader.$queryRaw<{ position: number; versionId: string | null; profileDigest: string | null; tovDigest: string | null; sourceDigest: string | null }[]>`
    SELECT position, "versionId", "profileDigest", "tovDigest", "sourceDigest"
    FROM "StudioRoomPublication" WHERE "roomId" = ${roomId} ORDER BY position
  `;
  return rows.map(row => {
    if (row.versionId) return { position: row.position, publication: { kind: "instrument-edition", versionId: row.versionId, ...(row.sourceDigest ? { sourceDigest: row.sourceDigest } : {}) } };
    if (row.tovDigest) return { position: row.position, publication: { kind: "tov-revision", revisionDigest: row.tovDigest } };
    if (!row.profileDigest) throw new Error("Incomplete Profile pin");
    return { position: row.position, publication: { kind: "profile-edition", revisionDigest: row.profileDigest } };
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
    async () => {
      const entries = await loadRoomEntries(room.roomId);
      return room.reference === veteransRoom
        ? entries.filter(entry => entry.publication.kind !== "profile-edition" || entry.position === profilePosition)
        : entries;
    },
    async (pin, context) => {
      if (pin.kind === "profile-edition") {
        return room.reference === veteransRoom
          ? resolveRoomProfile04(pin.revisionDigest, context.viewer)
          : resolveRoomProfile(pin.revisionDigest, context.viewer);
      }
      if (pin.kind !== "instrument-edition") return resolveRoomTov(pin.revisionDigest, context.viewer);
      if (pin.sourceDigest) {
        const source = await readInstitutionalBafoula(context.viewer);
        return source?.versionId === pin.versionId && source.digest === pin.sourceDigest
          ? { title: "Bafoula Source Authority", reference: "BAF-SAI-2026-001", edition: "1",
              readerPath: "/instruments/publications/bafoula/" + source.digest } : null;
      }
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
  if (!edition || (edition.instrument.reference === "FW-PROFILE-2026-001" && edition.version.number === 4)) {
    throw new Error("Use the exact canonical Profile pin for Edition 04");
  }
  if (reference === veteransRoom && ((position === profilePosition || position === 3 || position === 7) ||
      edition.instrument.reference !== veteransRoomInventory[position - 1] || edition.version.number !== 1)) {
    throw new Error("Edition does not match the Veterans Trust inventory");
  }
  const pdfDigest = reference === veteransRoom ? veteransPdfDigests[edition.instrument.reference] : undefined;
  if (pdfDigest && edition.document?.contentHash !== pdfDigest) {
    const files = await listEditionArtifacts(db, edition.version.id);
    if (!files.some(file => file.sha256 === pdfDigest && file.mediaType === "application/pdf" &&
      file.sealedAt?.getTime() === edition.version.issuedAt?.getTime())) {
      throw new Error("Canonical documentary bytes required");
    }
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
        "profileDigest" = NULL, "tovDigest" = NULL, "sourceDigest" = NULL
    `;
    if (position === 1) await tx.$executeRaw`
      UPDATE "StudioRoomManifest" SET "receptionVersionId" = ${versionId} WHERE "roomId" = ${room.roomId}
    `;
  }, serializable);
}

export async function pinCanonicalRoomPublication(reference: string, kind: "profile" | "profile-04" | "tov" | "bafoula") {
  const room = await findStudioRoom(reference);
  if ((reference === veteransRoom && kind === "profile") || (reference !== veteransRoom && kind === "profile-04")) {
    throw new Error("Exact Room Profile edition required");
  }
  const profile04 = kind === "profile-04" ? await issuedStudioProfile04() : null;
  const profile = kind === "profile" ? currentRoomProfile() : null;
  const profileDigest = profile04?.digest ?? (profile ? roomProjectionDigest(profile) : null);
  const tovDigest = kind === "tov" && await tovRevision04Available() ? currentRoomTov()?.publicationHash ?? null : null;
  const source = kind === "bafoula" ? await readInstitutionalBafoula() : null;
  const position = (kind === "profile" || kind === "profile-04") ? profilePosition : kind === "bafoula" ? 3 : 7;
  if (!room || room.state !== "DRAFT" || (!profileDigest && !tovDigest && !source)) throw new Error("Draft Room and canonical source required");
  await db.$transaction(async tx => {
    const [current] = await tx.$queryRaw<{ state: string }[]>`
      SELECT state FROM "StudioRoomManifest" WHERE "roomId" = ${room.roomId} FOR UPDATE
    `;
    if (current?.state !== "DRAFT") throw new Error("Room changed");
    if ((kind === "profile-04" && (await issuedStudioProfile04(tx))?.digest !== profileDigest) ||
        (kind === "tov" && !await tovRevision04Available(tx))) throw new Error("Publication standing changed");
    await tx.$executeRaw`
      INSERT INTO "StudioRoomPublication" (id, "roomId", position, "profileDigest", "tovDigest", "versionId", "sourceDigest")
      VALUES (${crypto.randomUUID()}, ${room.roomId}, ${position}, ${profileDigest}, ${tovDigest}, ${source?.versionId ?? null}, ${source?.digest ?? null})
      ON CONFLICT ("roomId", position) DO UPDATE SET "versionId" = EXCLUDED."versionId", "sourceDigest" = EXCLUDED."sourceDigest",
        "profileDigest" = EXCLUDED."profileDigest", "tovDigest" = EXCLUDED."tovDigest"
    `;
  }, serializable);
}
