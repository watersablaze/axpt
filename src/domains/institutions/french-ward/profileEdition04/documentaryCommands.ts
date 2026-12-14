import { randomUUID } from "node:crypto";
import { isAdmin } from "@/domains/auth/isAdmin";
import { loadPrincipalUserWithClient } from "@/domains/auth/loadPrincipalUserWithClient";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import type { Principal } from "@/domains/auth/types";
import { documentaryCatalog, documentaryContexts, resolveDocumentaryBinding, type Association } from "./documentaryCollection";

type Command = {
  action: "ADD" | "REMOVE" | "RESTORE" | "REORDER";
  reference: string;
  context: string;
  revision: number;
  position: number;
  digest: string;
  versionId: string;
};

export async function changeDocumentaryPlacement(actor: Pick<Principal, "userId" | "email">, input: Command) {
  const entry = documentaryCatalog.find(item => item.reference === input.reference);
  if (!entry || !documentaryContexts.some(item => item.key === input.context) ||
      !["ADD", "REMOVE", "RESTORE", "REORDER"].includes(input.action) ||
      !Number.isInteger(input.revision) || input.revision < 0 || input.revision >= 2147483647 ||
      !Number.isInteger(input.position) || input.position < 1 || input.position > 2147483647) {
    throw new Error("Invalid placement command");
  }

  for (let attempt = 1; ; attempt++) {
    try {
      return await atelierPrisma.$transaction(async tx => {
        const principal = await loadPrincipalUserWithClient(tx, actor.userId);
        const roles = principal?.userRoles.map(item => item.role.key);
        const permissions = principal?.userRoles.flatMap(item => item.role.rolePermissions.map(part => part.permission.key));
        if (!principal || principal.email !== actor.email || !isAdmin({ roles, permissions }) ||
            !permissions?.includes(PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE)) throw new Error("Placement authority required");

        const [row] = await tx.$queryRaw<Association[]>`
          SELECT * FROM "ProfileDocumentAssociation" WHERE "profileReference" = 'FW-PROFILE-2026-001'
            AND "profileEdition" = 4 AND "contextKey" = ${input.context}
            AND "publicationKind" = ${entry.kind} AND "publicationReference" = ${entry.reference}
            AND "publicationVersion" = ${entry.version}
          FOR UPDATE
        `;
        const binding = input.action === "ADD" || input.action === "RESTORE"
          ? await resolveDocumentaryBinding(tx, entry) : null;
        if ((input.action === "ADD" || input.action === "RESTORE") &&
            (!binding || binding.digest !== input.digest || (binding.versionId ?? "") !== input.versionId ||
              (row && (row.publicationDigest !== binding.digest || row.instrumentVersionId !== binding.versionId)))) {
          throw new Error("Approved publication binding is unavailable or changed");
        }

        const removed = input.action === "REMOVE";
        const position = removed ? row?.position ?? input.position : input.position;
        if (row && Boolean(row.removedAt) === removed && row.position === position) return row.rowRevision;
        if ((row?.rowRevision ?? 0) !== input.revision ||
            (input.action === "ADD" ? Boolean(row) : !row) ||
            (row && input.action !== "ADD" && Boolean(row.removedAt) !== (input.action === "RESTORE"))) {
          throw new Error("Placement changed. Reload before retrying.");
        }

        const id = row?.id ?? randomUUID();
        const revision = (row?.rowRevision ?? 0) + 1;
        const now = new Date();
        const digest = row?.publicationDigest ?? binding!.digest;
        const versionId = row?.instrumentVersionId ?? binding?.versionId ?? null;
        if (row) {
          const updated = await tx.$executeRaw`
            UPDATE "ProfileDocumentAssociation" SET "position" = ${position}, "rowRevision" = ${revision},
              "updatedAt" = ${now}, "updatedByUserId" = ${actor.userId}, "removedAt" = ${removed ? now : null}
            WHERE id = ${id} AND "rowRevision" = ${input.revision}
          `;
          if (updated !== 1) throw new Error("Placement changed. Reload before retrying.");
        } else {
          await tx.$executeRaw`
            INSERT INTO "ProfileDocumentAssociation" (id, "profileReference", "profileEdition", "contextKey", "publicationKind",
              "publicationReference", "publicationVersion", "publicationDigest", "instrumentVersionId", position,
              "createdByUserId", "updatedByUserId", "createdAt", "updatedAt")
            VALUES (${id}, 'FW-PROFILE-2026-001', 4, ${input.context}, ${entry.kind}, ${entry.reference},
              ${entry.version}, ${digest}, ${versionId}, ${position}, ${actor.userId}, ${actor.userId}, ${now}, ${now})
          `;
        }
        const event = { ADD: "ADDED", REMOVE: "REMOVED", RESTORE: "RESTORED", REORDER: "REORDERED" }[input.action];
        await tx.domainEvent.create({ data: {
          streamType: "ProfileDocumentAssociation", streamId: id, eventType: "PROFILE_DOCUMENT_ASSOCIATION_" + event,
          occurredAt: now, payload: {
            actorUserId: actor.userId, profileReference: "FW-PROFILE-2026-001", profileEdition: 4,
            contextKey: input.context, publicationKind: entry.kind, publicationReference: entry.reference,
            publicationVersion: entry.version, publicationDigest: digest, instrumentVersionId: versionId,
            before: row ? { position: row.position, revision: row.rowRevision, removed: Boolean(row.removedAt) } : null,
            after: { position, revision, removed },
          },
        } });
        return revision;
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      const failure = error as { code?: string; meta?: { code?: string; message?: string } };
      const retryable = failure.code === "P2034" || (failure.code === "P2010" &&
        (failure.meta?.code === "40001" || (failure.meta?.code === "23505" &&
          failure.meta.message?.includes("fw_profile_assoc_identity_key"))));
      if (attempt >= 3 || !retryable) throw error;
    }
  }
}
