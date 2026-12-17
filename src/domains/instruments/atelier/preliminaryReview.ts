import { createHash } from "node:crypto";
import { z } from "zod";
import type { Principal } from "@/domains/auth/types";
import { prisma as accessClient } from "@/infrastructure/db/prisma";
import { institutionalOperatorWhere } from "@/domains/institutional-access/frenchWardProfileAdministration";
import { decideInstitutionalAccessWithClient } from "@/domains/institutional-access/manageInstitutionalAccessWithClient";
import { revokeInstitutionalAccessWithClient } from "@/domains/institutional-access/consumeInstitutionalAccessWithClient";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { getEdition, isEditableEdition, serializable } from "./commands";
import { atelierPrisma } from "./db";
import { nativePayload, publicationDigest, readNativePayload } from "./nativeContent";

const scope = "SUPPORTING_DOCUMENT_VIEW" as const;
const prefix = (id: string) => "atelier-preliminary:" + id + ":";
const snapshot = z.object({
  policy: z.literal("ATELIER_NATIVE_PRELIMINARY_V1"),
  content: nativePayload,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  revision: z.number().int().positive(),
  profile: z.enum(["EDITORIAL", "FORMAL", "DOCUMENTARY"]),
}).strict();

function resource(pin: z.infer<typeof snapshot>) {
  return { scope, resourceReference: prefix(pin.content.instrumentId) + pin.content.versionId + ":" + pin.profile + ":" + pin.digest,
    resourceVersion: pin.revision };
}

export function readPreliminarySnapshot(value: unknown, binding: ReturnType<typeof resource>) {
  const parsed = snapshot.safeParse(value);
  if (!parsed.success) return null;
  const pin = parsed.data;
  const expected = resource(pin);
  if (pin.content.mode !== "NATIVE" || pin.content.supportingDocument ||
      pin.content.blocks.some(block => block.type === "document") ||
      publicationDigest(pin.content) !== pin.digest ||
      expected.scope !== binding.scope || expected.resourceReference !== binding.resourceReference ||
      expected.resourceVersion !== binding.resourceVersion) return null;
  return pin;
}

export async function grantPreliminaryReview(id: string, edition: number, actor: Principal, input: {
  revision: number; digest: string; email: string; name: string; institution: string; days: number;
}) {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      !input.name || input.name.length > 191 || !input.institution || input.institution.length > 191 ||
      !Number.isInteger(input.days) || input.days < 1 || input.days > 30) throw new Error("Invalid review particulars");
  const operatorWhere = institutionalOperatorWhere(actor, false);
  if (!operatorWhere) throw new Error("Institutional access operator required");

  const admitted = await atelierPrisma.$transaction(async tx => {
    if (!await tx.user.findFirst({ where: operatorWhere, select: { id: true } })) throw new Error("Institutional access operator required");
    const record = await getEdition(tx, id, edition);
    const publication = record?.publication;
    if (!record || !isEditableEdition(record) || !publication || publication.sealedAt ||
        publication.revision !== input.revision || publication.digest !== input.digest ||
        publication.mode !== "NATIVE" || record.document) throw new Error("Exact saved native draft required");
    const pin = snapshot.parse({
      policy: "ATELIER_NATIVE_PRELIMINARY_V1", content: readNativePayload(publication),
      revision: publication.revision, digest: publication.digest, profile: publication.profile,
    });
    const binding = resource(pin);
    if (!readPreliminarySnapshot(pin, binding) || pin.content.instrumentId !== id ||
        pin.content.versionId !== record.version.id || pin.content.edition !== edition) throw new Error("Draft binding mismatch");

    const latest = await tx.institutionalAccessGrant.findFirst({
      where: { ...binding, recipientEmail: email }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    });
    if (latest && !latest.revokedAt && latest.expiresAt > new Date()) return { grantId: latest.id } as const;
    const requestId = "atelier-preliminary-" + createHash("sha256")
      .update(JSON.stringify([binding, email, latest?.id])).digest("hex");
    const request = await tx.institutionalAccessRequest.upsert({
      where: { id: requestId }, update: {},
      create: {
        id: requestId, ...binding, requesterEmail: email, requesterName: input.name,
        institutionalAffiliation: input.institution, requesterCapacity: "Preliminary reviewer",
        purpose: "Nonbinding review of a fixed native draft revision",
        events: { create: { type: "REQUESTED", actorUserId: actor.userId, metadata: pin } },
      },
      include: { events: { where: { type: "REQUESTED" }, take: 2 } },
    });
    if (request.requesterEmail !== email || request.requesterName !== input.name ||
        request.institutionalAffiliation !== input.institution || request.events.length !== 1 ||
        !readPreliminarySnapshot(request.events[0].metadata, binding)) throw new Error("Review request mismatch");
    return { requestId, binding } as const;
  }, serializable);

  if ("grantId" in admitted && admitted.grantId) return admitted.grantId;
  if (!admitted.requestId || !admitted.binding) throw new Error("Preliminary review request missing");
  const result = await decideInstitutionalAccessWithClient({
    client: accessClient, actor, requestId: admitted.requestId,
    decision: "APPROVED", reason: "Authorize nonbinding preliminary draft review",
    expectedResource: admitted.binding, provisionRecipient: true,
    expiresAt: new Date(Date.now() + input.days * 86_400_000),
  });
  if (!result.grantId) throw new Error("Preliminary review grant was not established");
  return result.grantId;
}

export function listPreliminaryReviews(id: string) {
  return atelierPrisma.institutionalAccessGrant.findMany({
    where: { scope, resourceReference: { startsWith: prefix(id) } },
    select: { id: true, recipientEmail: true, resourceVersion: true, resourceReference: true, expiresAt: true, revokedAt: true },
    orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
  });
}

export async function revokePreliminaryReview(id: string, grantId: string, actor: Principal, reason: string) {
  if (!reason || reason.length > 500 ||
      !await atelierPrisma.institutionalAccessGrant.findFirst({
        where: { id: grantId, scope, resourceReference: { startsWith: prefix(id) } }, select: { id: true },
      })) throw new Error("Exact preliminary review grant and reason required");
  return revokeInstitutionalAccessWithClient({ client: accessClient, actor, grantId, reason, expectedScope: scope });
}

export async function viewPreliminaryReview(grantId: string, actor: Pick<Principal, "userId" | "email">) {
  return atelierPrisma.$transaction(async tx => {
    // Canonical revocation takes the same recipient lock.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actor.userId} FOR UPDATE`;
    const target = await tx.institutionalAccessGrant.findFirst({
      where: { id: grantId, scope, recipientUserId: actor.userId, resourceReference: { startsWith: "atelier-preliminary:" } },
      select: { resourceReference: true, resourceVersion: true },
    });
    if (!target) return null;
    const binding = { scope, ...target };
    const now = new Date();
    const access = await resolveInstitutionalAccessWithClient({ client: tx, identity: actor, grantId, action: "VIEW", ...binding, now });
    if (!access.allowed) return null;
    const events = await tx.institutionalAccessEvent.findMany({
      where: { requestId: access.grant.requestId, type: "REQUESTED", grantId: null },
      select: { metadata: true }, take: 2,
    });
    const pin = events.length === 1 ? readPreliminarySnapshot(events[0].metadata, binding) : null;
    if (!pin) return null;
    await tx.institutionalAccessGrant.update({ where: { id: grantId }, data: { lastAccessAt: now } });
    await tx.institutionalAccessGrant.updateMany({ where: { id: grantId, firstAccessAt: null }, data: { firstAccessAt: now } });
    await tx.institutionalAccessEvent.create({
      data: { requestId: access.grant.requestId, grantId, type: "VIEWED", actorUserId: actor.userId,
        occurredAt: now, metadata: { ...binding, digest: pin.digest, action: "VIEW" } },
    });
    return pin;
  });
}
