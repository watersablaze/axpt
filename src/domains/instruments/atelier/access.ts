import { readNativePayload } from "./nativeContent";
import { createHash, createCipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { Principal } from "@/domains/auth/types";
import { prisma as accessClient } from "@/infrastructure/db/prisma";
import { atelierPrisma as prisma } from "./db";
import { decideInstitutionalAccessWithClient } from "@/domains/institutional-access/manageInstitutionalAccessWithClient";
import { revokeInstitutionalAccessWithClient } from "@/domains/institutional-access/consumeInstitutionalAccessWithClient";
import { sendInstitutionalAccessNoticeWithClient } from "@/domains/institutional-access/sendProfileAccessNoticeWithClient";
import { resend } from "@/infrastructure/email/client";
import { editionResource, getEdition, isIssued } from "./commands";
import { atelierLogin } from "./paths";
import { renderInvitation, validateInvitation, type InvitationDraft } from "./correspondence";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";

export async function grantReviewer(id: string, number: number, actor: Principal, input: { name: string; email: string; institution: string; days: number }) {
  const { name, email, institution, days } = input;
  if (!name || name.length > 191 || !institution || institution.length > 191 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !validDays(days)) throw new Error("Invalid reviewer");
  const edition = await getEdition(prisma, id, number);
  if (!edition || !isIssued(edition)) throw new Error("Issued edition required");
  const resource = editionResource(id, number);
  const latest = await prisma.institutionalAccessGrant.findFirst({
    where: { ...resource, recipientEmail: email },
    orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
  });
  if (latest && !latest.revokedAt && latest.expiresAt > new Date()) throw new Error("Reviewer already has active access");
  const requestId = "atelier-" + createHash("sha256").update(JSON.stringify([id, ...(number === 1 ? [] : [number]), email, latest?.id])).digest("hex");
  const request = await prisma.institutionalAccessRequest.upsert({
    where: { id: requestId }, update: {},
    create: {
      id: requestId, ...resource, requesterEmail: email, requesterName: name,
      institutionalAffiliation: institution, requesterCapacity: "Designated reviewer",
      purpose: "Institutional documentary review", events: { create: { type: "REQUESTED", actorUserId: actor.userId } },
    },
  });
  if (request.requesterName !== name || request.institutionalAffiliation !== institution || request.requesterEmail !== email) {
    throw new Error("Resume pending grant using the original reviewer particulars");
  }
  await decideInstitutionalAccessWithClient({
    client: accessClient, actor, requestId, decision: "APPROVED",
    reason: latest ? "Reissue documentary review access" : "Issue documentary review access",
    expiresAt: expiry(days), provisionRecipient: true, expectedResource: resource,
  });
}

function validDays(days: number) {
  return Number.isInteger(days) && days >= 1 && days <= 30;
}

function expiry(days: number) {
  return new Date(Date.now() + days * 86_400_000);
}

async function exactGrant(id: string, number: number, grantId: string) {
  const grant = await prisma.institutionalAccessGrant.findFirst({
    where: { id: grantId, ...editionResource(id, number) },
  });
  if (!grant) throw new Error("Reviewer grant not found");
  return grant;
}

export async function revokeReviewer(id: string, number: number, grantId: string, actor: Principal, reason: string) {
  if (!reason || reason.length > 500) throw new Error("Revocation reason required");
  await exactGrant(id, number, grantId);
  await revokeInstitutionalAccessWithClient({
    client: accessClient, actor, grantId, reason, expectedScope: "SUPPORTING_DOCUMENT_VIEW",
  });
}

export async function renewReviewer(id: string, number: number, grantId: string, actor: Principal, days: number) {
  if (!validDays(days)) throw new Error("Invalid access duration");
  const edition = await getEdition(prisma, id, number);
  if (!edition || !isIssued(edition)) throw new Error("Issued edition required");
  await prisma.$transaction(async tx => {
    const now = new Date();
    const expiresAt = expiry(days);
    const grant = await tx.institutionalAccessGrant.findFirst({
      where: {
        id: grantId, ...editionResource(id, number), revokedAt: null, issuedAt: { lte: now },
        expiresAt: { gt: now, lt: expiresAt }, request: { status: "APPROVED" },
      },
    });
    if (!grant) throw new Error("Only an active grant can be extended");
    const updated = await tx.institutionalAccessGrant.updateMany({
      where: { id: grant.id, revokedAt: null, expiresAt: grant.expiresAt },
      data: { expiresAt },
    });
    if (!updated.count) throw new Error("Grant changed; reload and retry");
    await tx.institutionalAccessEvent.create({ data: {
      requestId: grant.requestId, grantId, type: "GRANTED", actorUserId: actor.userId,
      reason: "Documentary review access renewed",
      metadata: { previousExpiry: grant.expiresAt.toISOString(), expiresAt: expiresAt.toISOString() },
    } });
  });
}

export function invitationSender() {
  if (!process.env.RESEND_API_KEY?.trim()) return undefined;
  return [process.env.FRENCH_WARD_EMAIL_FROM, process.env.DSI_FROM_EMAIL, process.env.RESEND_FROM_EMAIL]
    .find(value => value?.trim())?.trim();
}

export async function invitationReadiness() {
  const transport = Boolean(invitationSender());
  const encryption = Boolean(process.env.LOG_SECRET?.trim());
  const ledger = await prisma.$transaction(async tx => {
    await tx.profileAccessNoticeDelivery.findFirst({ select: { id: true } });
    await tx.domainEvent.findFirst({ select: { id: true } });
    await tx.emailLog.findFirst({ select: { id: true } });
    return true;
  }).catch(() => false);
  return { transport, encryption, ledger };
}

export async function prepareInvitation(id: string, number: number, grantId: string) {
  const record = await getEdition(prisma, id, number);
  if (!record || !isIssued(record)) throw new Error("Issued edition required");
  const grant = await exactGrant(id, number, grantId);
  const access = await resolveInstitutionalAccessWithClient({
    client: accessClient, identity: { userId: grant.recipientUserId, email: grant.recipientEmail },
    ...editionResource(id, number), action: "VIEW", grantId,
  });
  if (!access.allowed) throw new Error("Active reviewer access required");
  const request = await prisma.institutionalAccessRequest.findUniqueOrThrow({
    where: { id: grant.requestId }, select: { requesterName: true },
  });
  const from = invitationSender();
  if (!from) throw new Error("Institutional email is not configured");
  return {
    grant, from,
    edition: {
      title: record.publication ? readNativePayload(record.publication).title : record.instrument.title, reference: record.instrument.reference, number: record.version.number,
      entrance: "https://www.axpt.io" + atelierLogin(id, record.version.number),
    },
    draft: {
      subject: "AXPT | Institutional document review",
      salutation: `Dear ${request.requesterName.trim().slice(0, 168)},`,
      message: "I invite you to review the institutional instrument below. Your access is available through the secure AXPT entrance.",
      closing: "Respectfully,",
      signature: "AXPT Institutional Correspondence",
    },
  };
}

function sealCorrespondence(mail: { subject: string; text: string; html: string; from: string; to: string; replyTo: string }, deliveryKey: string) {
  const secret = process.env.LOG_SECRET;
  if (!secret?.trim()) throw new Error("Correspondence record encryption is unavailable");
  const key = Buffer.from(hkdfSync("sha256", secret, "", "axpt-atelier-correspondence-v2", 32));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(deliveryKey));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(mail), "utf8"), cipher.final()]);
  return { version: 2, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") };
}

export type DispatchStage = "confirmation" | "draft" | "authorization" | "transport-config" | "encryption" | "claim" | "grant-recheck" | "provider" | "outcome";

export async function sendInvitation(id: string, number: number, grantId: string, actor: Principal, deliveryKey: string, draft: InvitationDraft, stage: (value: DispatchStage) => void) {
  stage("draft");
  validateInvitation(draft);
  stage("transport-config");
  if (!invitationSender()) throw new Error("Institutional email is not configured");
  stage("authorization");
  const { grant, from, edition } = await prepareInvitation(id, number, grantId);
  const resource = editionResource(id, edition.number);
  const mail = renderInvitation(draft, edition);
  stage("encryption");
  const sealed = sealCorrespondence({ ...mail, from, to: grant.recipientEmail, replyTo: "french-ward@axpt.io" }, deliveryKey);
  stage("authorization");
  return sendInstitutionalAccessNoticeWithClient({
    client: accessClient, actorUserId: actor.userId, requestId: grant.requestId, deliveryKey, from,
    send: ({ idempotencyKey, ...message }) => resend.emails.send(message, { idempotencyKey }),
  }, {
    scope: resource.scope, reference: resource.resourceReference, version: edition.number,
    render: () => mail,
    sealedCorrespondence: sealed,
    onStage: stage,
  });
}
