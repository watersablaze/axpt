import {
  isRecipientEntranceCredential,
} from "./credential";

import {
  escapeInstitutionalEmailHtml,
} from "../../../infrastructure/email/institutionalEmail";

export const RECIPIENT_ENTRANCE_ORIGIN =
  "https://axpt.io";

export function renderRecipientEntranceCorrespondence(
  input: {
    credential: string;
    expiresAt: Date;
    now: Date;
  },
) {
  if (
    !isRecipientEntranceCredential(input.credential) ||
    !Number.isFinite(input.now.getTime()) ||
    !Number.isFinite(input.expiresAt.getTime()) ||
    input.expiresAt <= input.now
  ) {
    return null;
  }

  const entrance = new URL(
    "/entrance/confirm",
    RECIPIENT_ENTRANCE_ORIGIN,
  );

  entrance.hash = input.credential;

  const href = escapeInstitutionalEmailHtml(
    entrance.toString(),
  );

  const expiry = input.expiresAt.toISOString();

  const subject =
    "AXPT — Secure institutional entrance";

  const text = [
    "AXPT",
    "",
    "Your institutional entrance is available.",
    "",
    "Continue through the secure link below and confirm entrance.",
    "",
    entrance.toString(),
    "",
    `This single-use link expires at ${expiry}.`,
    "",
    "Authentication does not change your institutional standing,",
    "permissions or existing authorization.",
    "",
    "If you did not request access, no action is required.",
  ].join("\n");

  const html = `
<!doctype html>
<html lang="en">
<body style="margin:0;background:#f3f4f6;color:#202830;font-family:Arial,sans-serif">
  <div style="max-width:560px;margin:32px auto;padding:32px;background:#ffffff">
    <div style="font-size:13px;letter-spacing:4px;color:#526273">
      AXPT
    </div>
    <h1 style="font-size:24px;font-weight:500;margin:32px 0 16px">
      Institutional entrance
    </h1>
    <p style="font-size:15px;line-height:1.7">
      Your institutional entrance is available.
      Continue through the secure link and confirm entrance.
    </p>
    <p style="margin:28px 0">
      <a href="${href}"
        style="display:inline-block;background:#243647;color:#ffffff;padding:14px 24px;text-decoration:none">
        Continue to AXPT
      </a>
    </p>
    <p style="font-size:13px;line-height:1.7;color:#526273">
      This single-use link expires at ${expiry}.
    </p>
    <hr style="border:0;border-top:1px solid #e1e5e9;margin:28px 0">
    <p style="font-size:12px;line-height:1.7;color:#526273">
      Authentication does not change your institutional standing,
      permissions or existing authorization.
      If you did not request access, no action is required.
    </p>
  </div>
</body>
</html>`;

  return { subject, text, html };
}

export type EntranceMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type EntranceMailResult = {
  data?: { id?: string } | null;
  error?: unknown;
};

export function createRecipientEntranceDelivery(
  dependencies: {
    sender(): string | null;
    send(mail: EntranceMail): Promise<EntranceMailResult>;
    now(): Date;
  },
) {
  return async function deliver(input: {
    email: string;
    credential: string;
    expiresAt: Date;
  }): Promise<"accepted" | "failed" | "unknown"> {
    let mail: EntranceMail;

    try {
      const from = dependencies.sender();

      const rendered =
        renderRecipientEntranceCorrespondence({
          credential: input.credential,
          expiresAt: input.expiresAt,
          now: dependencies.now(),
        });

      if (
        !from ||
        !rendered ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)
      ) {
        return "failed";
      }

      mail = {
        from,
        to: input.email,
        ...rendered,
      };
    } catch {
      return "failed";
    }

    try {
      const result = await dependencies.send(mail);

      if (!result.error && result.data?.id) {
        return "accepted";
      }

      /*
       * Do not infer definitive non-delivery
       * from an unqualified provider response.
       */
      return "unknown";
    } catch {
      return "unknown";
    }
  };
}
