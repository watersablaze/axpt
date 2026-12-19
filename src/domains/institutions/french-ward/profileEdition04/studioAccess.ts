import { createHash } from "node:crypto";
import type { Principal } from "@/domains/auth/types";
import { prisma } from "@/infrastructure/db/prisma";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { decideInstitutionalAccessWithClient } from "@/domains/institutional-access/manageInstitutionalAccessWithClient";
import { requirePublicationExecutor } from "../publicationDecision";
import { edition04 } from "./composition";
import { issuedStudioProfile04 } from "./studioPublication";

import { documentaryCatalog, readAssociations, resolveDocumentaryBinding } from "./documentaryCollection";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { sendInstitutionalAccessNoticeWithClient } from "@/domains/institutional-access/sendProfileAccessNoticeWithClient";
import { renderInvitation, validateInvitation, type InvitationDraft } from "@/domains/instruments/atelier/correspondence";
import { invitationSender } from "@/domains/instruments/atelier/correspondenceTransport";
import { resend } from "@/infrastructure/email/client";

export async function establishProfile04Access(actor: Principal, email: string, days: number, reason: string) {
  if (!Number.isInteger(days) || days < 1 || days > 30 || !reason || reason.length > 500) {
    throw new Error("Exact approved recipient, duration and basis required");
  }
  const { request, user } = await atelierPrisma.$transaction(async tx => {
    await requirePublicationExecutor(tx, actor.userId);
    const publication = await issuedStudioProfile04(tx);
    const user = await tx.user.findUnique({ where: { email }, select: { id: true, email: true, displayName: true } });
    if (!publication || !user || user.email !== email) throw new Error("Issued Profile and existing canonical recipient required");
    const id = "fw-profile04-" + createHash("sha256").update(JSON.stringify([user.id, email, publication.digest])).digest("hex");
    const request = await tx.institutionalAccessRequest.upsert({
      where: { id }, update: {},
      create: {
        id, ...edition04.resource, requesterName: user.displayName ?? user.email, requesterEmail: user.email,
        institutionalAffiliation: "Designated institutional recipient", requesterCapacity: "Reviewer",
        purpose: "Edition 04 review", events: { create: { type: "REQUESTED", actorUserId: actor.userId } },
      },
    });
    return { request, user };
  }, { isolationLevel: "Serializable" });
  if (request.status !== "PENDING") throw new Error("Existing Edition 04 decision must be reconciled before granting again");
  return decideInstitutionalAccessWithClient({
    client: prisma, actor, requestId: request.id, decision: "APPROVED", recipientUserId: user.id,
    expiresAt: new Date(Date.now() + days * 86_400_000), reason, expectedResource: edition04.resource,
  });
}

export async function establishStandaloneProfile04Permission(actor: Principal, input: {
  email: string; name: string; institution: string; days: number; reason: string;
  digest: string; document: string; provision: boolean;
}) {
  const { email, name, institution, days, reason, digest, document, provision } = input;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email !== email.toLowerCase() || email.length > 254 ||
      !reason || reason.length > 500 || !Number.isInteger(days) || days < 1 || days > 30) {
    throw new Error("Exact recipient, duration and approved basis required");
  }
  const admission = await atelierPrisma.$transaction(async tx => {
    await requirePublicationExecutor(tx, actor.userId);
    if ((await issuedStudioProfile04(tx))?.digest !== digest) throw new Error("Exact issued Edition 04 required");
    const matches = await tx.user.findMany({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true, email: true, displayName: true }, take: 2,
    });
    const user = matches[0];
    if (matches.length > 1 || (user && user.email !== email)) throw new Error("Canonical recipient reconciliation required");
    if (!user && (document || !provision || !name || name.length > 191 || !institution || institution.length > 191)) {
      throw new Error("Confirm new-recipient provisioning with verified name and institution");
    }
    let binding: typeof edition04.resource | NonNullable<Awaited<ReturnType<typeof resolveDocumentaryBinding>>>["resource"] =
      edition04.resource;
    let bindingDigest = digest;
    if (document) {
      if (!user) throw new Error("Existing canonical recipient required for supporting access");
      const entry = documentaryCatalog.find(item => item.reference === document);
      const exact = entry && await resolveDocumentaryBinding(tx, entry);
      const placements = await readAssociations(tx);
      if (!entry || !exact || !placements.some(item =>
        item.publicationReference === entry.reference && item.publicationVersion === entry.version &&
        item.publicationKind === entry.kind && item.publicationDigest === exact.digest &&
        item.instrumentVersionId === exact.versionId)) throw new Error("Exact available Edition 04 document association required");
      const profile = await resolveInstitutionalAccessWithClient({
        client: tx, identity: { userId: user.id, email }, ...edition04.resource, action: "VIEW",
      });
      if (!profile.allowed) throw new Error("Active exact Edition 04 permission required first");
      binding = exact.resource;
      bindingDigest = exact.digest;
    }
    const latest = await tx.institutionalAccessGrant.findFirst({
      where: { ...binding, recipientEmail: email },
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    });
    if (latest && !latest.revokedAt && latest.expiresAt > new Date()) throw new Error("An active exact permission already exists");
    const id = "fw-profile04-reception-" + createHash("sha256")
      .update(JSON.stringify([binding, bindingDigest, email, latest?.id])).digest("hex");
    const request = await tx.institutionalAccessRequest.upsert({
      where: { id }, update: {},
      create: {
        id, ...binding, requesterEmail: email, requesterName: user?.displayName || name || email,
        institutionalAffiliation: institution || "Designated institutional recipient", requesterCapacity: "Reviewer",
        purpose: document ? "Edition 04 supporting-document review" : "Standalone Edition 04 reception",
        events: { create: { type: "REQUESTED", actorUserId: actor.userId, metadata: { publicationDigest: bindingDigest } } },
      },
    });
    if (request.requesterEmail !== email || request.status !== "PENDING" || (!user &&
      (request.requesterName !== name || request.institutionalAffiliation !== institution))) {
      throw new Error("Existing request requires reconciliation");
    }
    return { id, binding, user };
  }, { isolationLevel: "Serializable" });

  return decideInstitutionalAccessWithClient({
    client: prisma, actor, requestId: admission.id, decision: "APPROVED",
    recipientUserId: admission.user?.id, provisionRecipient: !admission.user,
    expiresAt: new Date(Date.now() + days * 86_400_000), reason, expectedResource: admission.binding,
  });
}

export async function renewStandaloneProfile04Permission(actor: Principal, input: {
  grantId: string; email: string; digest: string; expectedExpiry: string; days: number; reason: string;
}) {
  const { grantId, email, digest, expectedExpiry, days } = input;
  const reason = input.reason.trim();
  if (!Number.isInteger(days) || days < 1 || days > 30 || !reason || reason.length > 500) {
    throw new Error("Approved duration and renewal basis required");
  }
  return atelierPrisma.$transaction(async tx => {
    await requirePublicationExecutor(tx, actor.userId);
    if ((await issuedStudioProfile04(tx))?.digest !== digest) throw new Error("Exact issued Edition 04 required");
    const grant = await tx.institutionalAccessGrant.findFirst({
      where: { id: grantId, ...edition04.resource, recipientEmail: email },
    });
    if (!grant || grant.expiresAt.toISOString() !== expectedExpiry) throw new Error("Exact reviewed Profile permission required");
    const now = new Date();
    const access = await resolveInstitutionalAccessWithClient({
      client: tx, grantId, identity: { userId: grant.recipientUserId, email },
      ...edition04.resource, action: "VIEW", now,
    });
    const expiresAt = new Date(now.getTime() + days * 86_400_000);
    if (!access.allowed || expiresAt <= grant.expiresAt) throw new Error("Only an active Profile permission can be extended");
    const updated = await tx.institutionalAccessGrant.updateMany({
      where: { id: grant.id, revokedAt: null, expiresAt: grant.expiresAt },
      data: { expiresAt },
    });
    if (updated.count !== 1) throw new Error("Profile permission changed. Review it again.");
    await tx.institutionalAccessEvent.create({ data: {
      requestId: grant.requestId, grantId, type: "GRANTED", actorUserId: actor.userId, reason,
      metadata: { action: "RENEW_PROFILE_ACCESS", publicationDigest: digest,
        previousExpiry: grant.expiresAt.toISOString(), expiresAt: expiresAt.toISOString() },
    } });
  }, { isolationLevel: "Serializable" });
}

export async function prepareStandaloneProfile04Notice(actor: Principal, grantId: string, digest: string) {
  await requirePublicationExecutor(atelierPrisma, actor.userId);
  const publication = await issuedStudioProfile04();
  if (!publication || publication.digest !== digest) throw new Error("Exact issued Edition 04 required");
  const grant = await atelierPrisma.institutionalAccessGrant.findFirst({
    where: { id: grantId, ...edition04.resource },
    include: { request: { select: { requesterName: true } } },
  });
  if (!grant) throw new Error("Exact Profile grant required");
  const access = await resolveInstitutionalAccessWithClient({
    client: prisma, grantId, identity: { userId: grant.recipientUserId, email: grant.recipientEmail },
    ...edition04.resource, action: "VIEW",
  });
  if (!access.allowed) throw new Error("Active Profile grant required");
  return { grant, edition: { title: publication.title, reference: edition04.resource.resourceReference,
    number: 4, entrance: "https://www.axpt.io/login?next=" + encodeURIComponent(edition04.path) } };
}

export async function sendStandaloneProfile04Notice(actor: Principal, grantId: string, digest: string, deliveryKey: string, draft: InvitationDraft) {
  validateInvitation(draft);
  const from = invitationSender();
  if (!from) throw new Error("Institutional correspondence sender unavailable");
  const { grant, edition } = await prepareStandaloneProfile04Notice(actor, grantId, digest);
  return sendInstitutionalAccessNoticeWithClient({
    client: prisma, actorUserId: actor.userId, requestId: grant.requestId, deliveryKey, from,
    send: ({ idempotencyKey, ...message }) => resend.emails.send(message, { idempotencyKey }),
  }, {
    scope: edition04.resource.scope, reference: edition04.resource.resourceReference, version: edition04.resource.resourceVersion,
    render: () => renderInvitation(draft, edition), sealProfileComposition: true,
    revalidatePublication: async () => {
      await prepareStandaloneProfile04Notice(actor, grantId, digest);
      return true;
    },
  });
}
