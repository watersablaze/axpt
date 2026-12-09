import type { Principal } from "@/domains/auth/types";
import { prisma } from "@/infrastructure/db/prisma";
import { sendInstitutionalAccessNoticeWithClient } from "@/domains/institutional-access/sendProfileAccessNoticeWithClient";
import { resend } from "@/infrastructure/email/client";
import { renderInvitation, validateInvitation, type InvitationDraft } from "../atelier/correspondence";
import { invitationSender, sealCorrespondence } from "../atelier/correspondenceTransport";
import { findStudioRoom, hasRoomGrant, roomLibrary, roomPath, veteransRoomInventory } from "./room";
import { listRoomGrants } from "./roomAccess";

export async function sendRoomInvitation(reference: string, id: string, actor: Principal, deliveryKey: string, draft: InvitationDraft) {
  validateInvitation(draft);
  const room = await findStudioRoom(reference);
  const grant = room && (await listRoomGrants(room.roomId)).find(item => item.id === id);
  const from = invitationSender();
  if (!room || !grant || !from || grant.revokedAt || grant.expiresAt <= new Date() ||
      !await hasRoomGrant(room, { userId: grant.recipientUserId, email: grant.recipientEmail })) {
    throw new Error("Active Room access and correspondence configuration required");
  }
  if (reference === "FW-SR-VT-001") {
    const library = await roomLibrary(room, { userId: grant.recipientUserId, email: grant.recipientEmail });
    if (!veteransRoomInventory.every(item => library?.some(publication => publication.reference === item))) {
      throw new Error("The Veterans Trust invitation requires a complete eligible library");
    }
  }
  const mail = renderInvitation(draft, {
    title: room.title, reference: room.reference, number: 1,
    entrance: "https://www.axpt.io/login?next=" + encodeURIComponent(roomPath(reference)),
  });
  return sendInstitutionalAccessNoticeWithClient({
    client: prisma, actorUserId: actor.userId, requestId: grant.requestId, deliveryKey, from,
    send: ({ idempotencyKey, ...message }) => resend.emails.send(message, { idempotencyKey }),
  }, {
    scope: "STUDIO_ROOM_VIEW", reference: "studio-room:" + room.roomId, version: 1, render: () => mail,
    sealedCorrespondence: sealCorrespondence({ ...mail, from, to: grant.recipientEmail,
      replyTo: "french-ward@axpt.io" }, deliveryKey),
  });
}
