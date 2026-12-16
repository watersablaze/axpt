import type { Principal } from "../auth/types";
import { canAdministerFrenchWardProfile } from "./frenchWardProfileAdministration";
import type { PrismaClient } from "@prisma/client";
import { projectFrenchWardInstitutionalProfile } from
  "../institutions/french-ward/projectFrenchWardInstitutionalProfile";

import { sealCorrespondence } from "../instruments/atelier/correspondenceTransport";
import { renderProfileAccessNotice, type ProfileNoticeDraft } from "./profileAccessNotice";

type MailInput = {
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
};

type MailResult = {
  data?: { id?: string } | null;
  error?: unknown;
};

/**
 * Operator-authorized dispatch only. The route must verify
 * INSTITUTIONAL_ACCESS_MANAGE before calling this service.
 *
 * deliveryKey identifies one explicitly confirmed send operation.
 * Replays do not send again. A deliberate resend requires a new key.
 */
type NoticeDeliveryInput = {
  client: PrismaClient;
  actorUserId: string;
  requestId: string;
  deliveryKey: string;
  from: string;
  send: (mail: MailInput) => Promise<MailResult>;
  now?: Date;
  scopedActor?: Principal;
};

export async function sendProfileAccessNoticeWithClient(input: NoticeDeliveryInput & { draft: ProfileNoticeDraft }) {
  const profile = projectFrenchWardInstitutionalProfile();
  return sendInstitutionalAccessNoticeWithClient(input, {
    scope: "PROFILE_VIEW",
    reference: profile.reference,
    version: profile.version,
    render: () => renderProfileAccessNotice(input.draft),
    sealProfileComposition: true,
  });
}

export async function sendInstitutionalAccessNoticeWithClient(
  input: NoticeDeliveryInput,
  resource: {
    scope: "PROFILE_VIEW" | "SUPPORTING_DOCUMENT_VIEW" | "STUDIO_ROOM_VIEW";
    reference: string;
    version: number;
    render: () => { subject: string; text: string; html: string };
    onStage?: (stage: "claim" | "grant-recheck" | "provider" | "outcome") => void;
    sealProfileComposition?: boolean;
    revalidatePublication?: () => Promise<boolean>;
    sealedCorrespondence?: { version: number; iv: string; tag: string; ciphertext: string };
  },
) {
  const profileNotice = resource.scope === "PROFILE_VIEW";
  const {
    client, actorUserId, requestId, deliveryKey, from, send,
  } = input;
  const now = input.now ?? new Date();

  if (
    !actorUserId.trim() ||
    !requestId.trim() ||
    !/^[a-zA-Z0-9_-]{16,128}$/.test(deliveryKey) ||
    !from.trim() ||
    !Number.isFinite(now.getTime())
  ) {
    throw new Error("PROFILE_NOTICE_INPUT_INVALID");
  }

  if (input.scopedActor && !await canAdministerFrenchWardProfile(client, input.scopedActor)) {
    throw new Error("PROFILE_NOTICE_GRANT_UNAVAILABLE");
  }

  const request = await client.institutionalAccessRequest.findUnique({
    where: { id: requestId },
    include: {
      grant: {
        include: { recipient: { select: { id: true, email: true } } },
      },
    },
  });

  const grant = request?.grant;
  const email = request?.requesterEmail.trim().toLowerCase();

  if (
    !request ||
    request.status !== "APPROVED" ||
    String(request.scope) !== resource.scope ||
    request.resourceReference !== resource.reference ||
    request.resourceVersion !== resource.version ||
    !grant ||
    grant.requestId !== request.id ||
    String(grant.scope) !== resource.scope ||
    grant.resourceReference !== resource.reference ||
    grant.resourceVersion !== resource.version ||
    grant.revokedAt ||
    grant.issuedAt > now ||
    grant.expiresAt <= now ||
    grant.recipientEmail !== email ||
    grant.recipient.email !== email ||
    grant.recipientUserId !== grant.recipient.id
  ) {
    throw new Error("PROFILE_NOTICE_GRANT_UNAVAILABLE");
  }

  const mail = {
    ...resource.render(), from, to: email!, replyTo: "french-ward@axpt.io",
  };
  const sealed = resource.sealProfileComposition
    ? sealCorrespondence(mail, deliveryKey, "axpt-profile-access-notice-v1")
    : resource.sealedCorrespondence;

  // Durable claim precedes the external side effect.
  // An uncertain provider result must never trigger an automatic resend.
  resource.onStage?.("claim");
  let claim;
  try {
    const data = {
      deliveryKey, requestId, grantId: grant.id, actorUserId, recipientEmail: email, status: "SENDING",
    };
    claim = sealed
      ? await client.$transaction(async (tx: Pick<PrismaClient, "profileAccessNoticeDelivery" | "domainEvent">) => {
          const attempt = await tx.profileAccessNoticeDelivery.create({ data });
          await tx.domainEvent.create({ data: {
            streamType: "ProfileAccessNoticeDelivery",
            streamId: attempt.id,
            eventType: profileNotice ? "PROFILE_ACCESS_NOTICE_CORRESPONDENCE_SEALED" : "INSTRUMENT_ACCESS_NOTICE_CORRESPONDENCE_SEALED",
            payload: { deliveryKey, requestId, grantId: grant.id, correspondence: sealed },
          } });
          return attempt;
        })
      : await client.profileAccessNoticeDelivery.create({ data });
  } catch (error) {
    const existing = await client.profileAccessNoticeDelivery.findUnique({
      where: { deliveryKey },
    });
    if (
      existing &&
      existing.requestId === requestId &&
      existing.grantId === grant.id &&
      existing.recipientEmail === email
    ) {
      return {
        status: existing.status,
        messageId: existing.messageId,
        alreadyAttempted: true,
      };
    }
    if (existing) throw new Error("PROFILE_NOTICE_KEY_CONFLICT");

    // PostgreSQL partial unique index: one unresolved attempt per grant.
    // A different delivery key cannot bypass the active claim.
    const isUniqueConflict =
      error !== null &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002";

    if (isUniqueConflict) {
      const unresolved = await client.profileAccessNoticeDelivery.findFirst({
        where: {
          grantId: grant.id,
          status: { in: ["SENDING", "DELIVERY_UNKNOWN"] },
        },
        select: { id: true },
      });
      if (unresolved) {
        throw new Error("PROFILE_NOTICE_UNRESOLVED_ATTEMPT");
      }
    }

    throw error;
  }


  // Recheck the complete entitlement after the durable delivery claim
  // and immediately before the external provider operation.
  resource.onStage?.("grant-recheck");
  const dispatchNow = input.now ?? new Date();

  const liveGrant = await client.institutionalAccessGrant.findFirst({
    where: {
      id: grant.id,
      requestId: request.id,
      recipientUserId: grant.recipientUserId,
      recipientEmail: email,
      scope: request.scope,
      resourceReference: resource.reference,
      resourceVersion: resource.version,
      issuedAt: { lte: dispatchNow },
      expiresAt: { gt: dispatchNow },
      revokedAt: null,
      recipient: {
        id: grant.recipientUserId,
        email,
      },
      request: {
        status: "APPROVED",
        requesterEmail: email,
        scope: request.scope,
        resourceReference: resource.reference,
        resourceVersion: resource.version,
      },
    },
    select: { id: true },
  });

  if (!liveGrant || (input.scopedActor && !await canAdministerFrenchWardProfile(client, input.scopedActor)) ||
      (resource.revalidatePublication && !await resource.revalidatePublication().catch(() => false))) {
    resource.onStage?.("outcome");
    // No message was sent. Close the claim and retain operator provenance.
    await client.$transaction(async (tx: Pick<
      PrismaClient,
      "profileAccessNoticeDelivery" | "domainEvent"
    >) => {
      await tx.profileAccessNoticeDelivery.update({
        where: { id: claim.id },
        data: {
          status: "BLOCKED",
          error: "GRANT_NO_LONGER_VALID",
        },
      });

      await tx.domainEvent.create({
        data: {
          streamType: "ProfileAccessNoticeDelivery",
          streamId: claim.id,
          eventType: profileNotice ? "PROFILE_ACCESS_NOTICE_DISPATCH_BLOCKED" : "INSTRUMENT_ACCESS_NOTICE_DISPATCH_BLOCKED",
          payload: {
            deliveryKey,
            requestId,
            grantId: grant.id,
            actorUserId,
            reason: "GRANT_NO_LONGER_VALID",
          },
        },
      });
    });

    return {
      status: "BLOCKED",
      messageId: null,
      alreadyAttempted: false,
    };
  }

  let status = "DELIVERY_UNKNOWN";
  let messageId: string | null = null;
  let errorCode: string | null = "PROVIDER_OUTCOME_UNKNOWN";

  resource.onStage?.("provider");
  try {
    const response = await send({ ...mail, idempotencyKey: deliveryKey });

    if (response.error) {
      status = "FAILED";
      errorCode = "PROVIDER_REJECTED";
    } else if (response.data?.id) {
      status = "ACCEPTED";
      messageId = response.data.id;
      errorCode = null;
    }
  } catch {
    // Unknown whether the provider accepted the request.
    // Do not repeat this delivery key.
  }

  resource.onStage?.("outcome");
  await client.$transaction(async (tx: Pick<
    PrismaClient,
    "profileAccessNoticeDelivery" | "emailLog" | "domainEvent"
  >) => {
    await tx.profileAccessNoticeDelivery.update({
      where: { id: claim.id },
      data: { status, messageId, error: errorCode },
    });

    await tx.emailLog.create({
      data: {
        type: profileNotice ? "FW_PROFILE_ACCESS_NOTICE" : "INSTRUMENT_ACCESS_NOTICE",
        from,
        to: email!,
        subject: sealed
          ? (profileNotice ? "French-Ward | Institutional Profile Access" : "AXPT institutional document review")
          : mail.subject,
        status,
        messageId,
        rawPayload: {
          deliveryKey,
          requestId,
          grantId: grant.id,
          error: errorCode,
        },
      },
    });

    await tx.domainEvent.create({
      data: {
        streamType: "ProfileAccessNoticeDelivery",
        streamId: claim.id,
        eventType: profileNotice ? "PROFILE_ACCESS_NOTICE_DISPATCH_RECORDED" : "INSTRUMENT_ACCESS_NOTICE_DISPATCH_RECORDED",
        payload: {
          deliveryKey,
          requestId,
          grantId: grant.id,
          actorUserId,
          status,
          messageId,
          error: errorCode,
        },
      },
    });
  });

  return { status, messageId, alreadyAttempted: false };
}
