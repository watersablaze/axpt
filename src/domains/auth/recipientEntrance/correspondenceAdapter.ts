import "server-only";

import {
  createRecipientEntranceDelivery,
} from "./correspondence";

function sender(): string | null {
  const from = (
    process.env.AUTH_EMAIL_FROM ??
    process.env.RESEND_FROM_EMAIL ??
    process.env.EMAIL_FROM ??
    "AXPT <connect@axpt.io>"
  ).trim();

  return from || null;
}

export function recipientEntranceTransportReady() {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() &&
    sender(),
  );
}

export const deliverRecipientEntrance =
  createRecipientEntranceDelivery({
    sender,

    now: () => new Date(),

    async send(mail) {
      const { resend } =
        await import("@/infrastructure/email/client");

      return resend.emails.send(mail);
    },
  });
