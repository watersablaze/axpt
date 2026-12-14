import { createHash } from "node:crypto";
import type { Principal } from "@/domains/auth/types";
import { prisma } from "@/infrastructure/db/prisma";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { decideInstitutionalAccessWithClient } from "@/domains/institutional-access/manageInstitutionalAccessWithClient";
import { requirePublicationExecutor } from "../publicationDecision";
import { edition04 } from "./composition";
import { issuedStudioProfile04 } from "./studioPublication";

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
