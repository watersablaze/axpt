import { createHash } from "node:crypto";
import type { Prisma } from "@axpt/source-authority-join";
import { prisma } from "@/infrastructure/db/prisma";
import { resend } from "@/infrastructure/email/client";
import { invitationSender, sealCorrespondence } from "../atelier/correspondenceTransport";
import { KOMAAS_FOUNDATIONAL, resolveKomaasFoundationalParticipation } from "./komaasFoundationalParticipation";
import { renderChamberInvitation, type ChamberDraft, type ChamberPerson } from "./komaasInvitationEmail";

const streamType = "KOMAAS_FOUNDATIONAL_CORRESPONDENCE";
export type ChamberDelivery = "NOT_SENT" | "IN_PROGRESS" | "ACCEPTED" | "STOPPED" | "REVIEW_REQUIRED";
type Actor = { userId: string; sessionId: string };
type Ledger = Pick<Prisma.TransactionClient, "domainEvent">;

function claimKey(invitationId: string) {
  return "komaas-invitation-" + createHash("sha256").update(invitationId).digest("hex");
}

export async function chamberDeliveryStanding(invitationId: string): Promise<ChamberDelivery> {
  const event = await prisma.domainEvent.findUnique({
    where: { id: claimKey(invitationId) }, select: { eventType: true, streamType: true, streamId: true },
  });
  if (!event) return "NOT_SENT";
  if (event.streamType !== streamType || event.streamId !== invitationId) return "REVIEW_REQUIRED";
  if (event.eventType === "ACCEPTED" || event.eventType === "STOPPED" || event.eventType === "REVIEW_REQUIRED") return event.eventType;
  return "IN_PROGRESS";
}

export async function chamberInvitationUnexpired(client: Ledger, invitationId: string, now: Date) {
  const event = await client.domainEvent.findUnique({ where: { id: invitationId }, select: { payload: true } });
  const payload = event?.payload;
  return !!payload && typeof payload === "object" && !Array.isArray(payload) &&
    typeof payload.expiresAt === "string" && Date.parse(payload.expiresAt) > now.getTime();
}

async function currentInvitation(tx: Prisma.TransactionClient, actor: Actor, person: ChamberPerson, invitationId: string) {
  const target = KOMAAS_FOUNDATIONAL.recipients[person];
  // Use the same participant lock as Chambers invite, revoke and acknowledgment.
  const user = await tx.$queryRaw<{ email: string }[]>`SELECT email FROM "User" WHERE id=${target.id} AND email=${target.email} FOR UPDATE`;
  if (user.length !== 1) return null;
  const now = new Date();
  const session = await tx.session.findFirst({
    where: { id: actor.sessionId, userId: actor.userId, status: "active", endedAt: null, invalidatedAt: null, expiresAt: { gt: now } },
    select: { id: true },
  });
  if (!session) return null;
  const state = await resolveKomaasFoundationalParticipation({ client: tx, userId: target.id, email: user[0].email, now });
  if (state.stage === "DENIED" || state.invitationId !== invitationId ||
      !await chamberInvitationUnexpired(tx, invitationId, now)) return null;
  return user[0].email;
}

export async function dispatchKomaasInvitation(actor: Actor, person: ChamberPerson, invitationId: string, draft: ChamberDraft, authorized: () => Promise<boolean>) {
  const from = invitationSender();
  if (!from || !process.env.LOG_SECRET?.trim()) throw new Error("Correspondence unavailable");
  const rendered = renderChamberInvitation(draft);
  const id = claimKey(invitationId);
  const claimed = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const to = await currentInvitation(tx, actor, person, invitationId);
    if (!to || await tx.domainEvent.findUnique({ where: { id }, select: { id: true } })) return false;
    const mail = { ...rendered, from, to, replyTo: "french-ward@axpt.io" };
    await tx.domainEvent.create({ data: {
      id, streamType, streamId: invitationId, eventType: "IN_PROGRESS",
      payload: { sealed: sealCorrespondence(mail, id, "axpt-komaas-correspondence-v1") },
      metadata: { actorUserId: actor.userId, participantUserId: KOMAAS_FOUNDATIONAL.recipients[person].id },
    } });
    return true;
  });
  if (!claimed) return { standing: await chamberDeliveryStanding(invitationId), claimed: false };

  try {
    // The claim is durable before provider contact. Hold the participant lock
    // through the single provider attempt so revocation cannot pass its recheck.
    const standing = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const to = await authorized() ? await currentInvitation(tx, actor, person, invitationId) : null;
      let eventType: ChamberDelivery = "STOPPED";
      let providerId: string | null = null;
      if (to) {
        const result = await resend.emails.send({ ...rendered, from, to, replyTo: "french-ward@axpt.io" }, { idempotencyKey: id });
        providerId = result.error ? null : result.data?.id ?? null;
        eventType = providerId ? "ACCEPTED" : "REVIEW_REQUIRED";
      }
      await tx.domainEvent.update({ where: { id }, data: {
        eventType, processedAt: new Date(),
        metadata: { actorUserId: actor.userId, participantUserId: KOMAAS_FOUNDATIONAL.recipients[person].id, providerId },
      } });
      return eventType;
    }, { timeout: 15000 });
    return { standing, claimed: true };
  } catch {
    // An indeterminate provider result is terminal for automated dispatch.
    await prisma.domainEvent.updateMany({
      where: { id, eventType: "IN_PROGRESS", processedAt: null },
      data: { eventType: "REVIEW_REQUIRED", processedAt: new Date() },
    }).catch(() => undefined);
    return { standing: await chamberDeliveryStanding(invitationId), claimed: true };
  }
}
