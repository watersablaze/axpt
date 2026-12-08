import { createCipheriv, hkdfSync, randomBytes } from "node:crypto";

export function invitationSender() {
  if (!process.env.RESEND_API_KEY?.trim()) return undefined;
  return [process.env.FRENCH_WARD_EMAIL_FROM, process.env.DSI_FROM_EMAIL, process.env.RESEND_FROM_EMAIL]
    .find(value => value?.trim())?.trim();
}

export function sealCorrespondence(mail: { subject: string; text: string; html: string; from: string; to: string; replyTo: string }, deliveryKey: string, context = "axpt-atelier-correspondence-v2") {
  const secret = process.env.LOG_SECRET;
  if (!secret?.trim()) throw new Error("Correspondence record encryption is unavailable");
  const key = Buffer.from(hkdfSync("sha256", secret, "", context, 32));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(deliveryKey));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(mail), "utf8"), cipher.final()]);
  return { version: 2, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") };
}
