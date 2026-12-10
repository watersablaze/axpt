import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

export function invitationSender() {
  if (!process.env.RESEND_API_KEY?.trim()) return undefined;
  return [process.env.FRENCH_WARD_EMAIL_FROM, process.env.DSI_FROM_EMAIL, process.env.RESEND_FROM_EMAIL]
    .find(value => value?.trim())?.trim();
}

export function correspondenceKey(context: string) {
  const secret = process.env.LOG_SECRET;
  if (!secret?.trim()) throw new Error("Correspondence record encryption is unavailable");
  return Buffer.from(hkdfSync("sha256", secret, "", context, 32));
}

export function sealCorrespondence(mail: { subject: string; text: string; html: string; from: string; to: string; replyTo: string }, deliveryKey: string, context = "axpt-atelier-correspondence-v2") {
  return sealCorrespondenceRecord(mail, deliveryKey, context);
}

export function sealCorrespondenceRecord(value: object, deliveryKey: string, context: string) {
  const key = correspondenceKey(context);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(deliveryKey));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { version: 2, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") };
}

export function openCorrespondenceRecord(envelope: unknown, deliveryKey: string, context: string): unknown {
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) throw Error("Invalid correspondence envelope");
  const { version, iv, tag, ciphertext } = envelope as Record<string, unknown>;
  if (version !== 2 || typeof iv !== "string" || typeof tag !== "string" || typeof ciphertext !== "string") {
    throw Error("Invalid correspondence envelope");
  }
  const nonce = Buffer.from(iv, "base64");
  const authTag = Buffer.from(tag, "base64");
  if (nonce.length !== 12 || authTag.length !== 16) throw Error("Invalid correspondence envelope");
  const decipher = createDecipheriv("aes-256-gcm", correspondenceKey(context), nonce, { authTagLength: 16 });
  decipher.setAAD(Buffer.from(deliveryKey));
  decipher.setAuthTag(authTag);
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]).toString("utf8"));
}
