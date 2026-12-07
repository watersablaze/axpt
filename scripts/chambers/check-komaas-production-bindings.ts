import { PrismaClient } from "@prisma/client";
import type { Prisma } from "@axpt/source-authority-join";
import { KOMAAS_FOUNDATIONAL } from "../../src/domains/instruments/access/komaasFoundationalParticipation";
import { mapKomaasDirectoryMembers } from "../../src/domains/institutions/french-ward/commercial/loe/mapKomaasDirectoryMembers";
import { resolveKomaasLoeNominationScope } from "../../src/domains/institutions/french-ward/commercial/loe/resolveKomaasLoeNominationScope";
import { FRENCH_WARD_ACTION, resolveFrenchWardActionAuthorityWithClient } from "../../src/domains/institutions/french-ward/governance/resolveFrenchWardActionAuthorityWithClient";

async function main() {
  const expectedDatabase = process.env.AXPT_KK_EXPECTED_DATABASE;
  const reference = process.env.KOMAAS_SHARED_COORDINATION_BINDING_REFERENCE;
  if (!process.env.DATABASE_URL || !expectedDatabase || !reference) {
    throw new Error("Production database and binding settings required");
  }

  const client = new PrismaClient();
  try {
    await client.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const [identity] = await tx.$queryRaw<{ name: string; readOnly: string }[]>`
        SELECT current_database() AS name, current_setting('transaction_read_only') AS "readOnly"
      `;
      if (identity?.name !== expectedDatabase || identity.readOnly !== "on") throw new Error("Database identity mismatch");
      const now = new Date();
      const coordinator = KOMAAS_FOUNDATIONAL.recipients.komana.id;
      const active = { state: "ACTIVE" as const, effectiveAt: { lte: now }, revokedAt: null };
      const binding = await tx.institutionalCoordinationBinding.findFirst({
        where: {
          ...active, reference, representativeUserId: coordinator,
          instrument: { is: { reference: KOMAAS_FOUNDATIONAL.reference, kind: "COOPERATION_FRAMEWORK",
            status: { in: ["EXECUTED", "ACTIVE"] } } },
          authority: { is: { authorityClass: { not: "PROHIBITED" }, revokedAt: null,
            effectiveAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } },
        },
        select: { id: true, instrumentId: true },
      });
      if (!binding) throw new Error("Active production binding unavailable");
      const members: { id: string; institutionPartyId: string }[] = await tx.institutionalCoordinationMember.findMany({
        where: { ...active, bindingId: binding.id, instrumentId: binding.instrumentId,
          institutionParty: { is: { instrumentId: binding.instrumentId } },
          evidence: { is: { instrumentId: binding.instrumentId } } },
        select: { id: true, institutionPartyId: true },
      });
      const mappings = mapKomaasDirectoryMembers(process.env.KOMAAS_LOE_DIRECTORY_MEMBER_IDS, members);
      for (const slot of Array.from({length: 5}, (_, index) => "asset-0" + (index + 1))) {
        console.log(slot + "=" + (mappings.some(item => item.displayEntryId === slot) ? "ACTIVE_MATCH" : "UNRESOLVED"));
      }
      const distinct = new Set(mappings.map(item => item.member.institutionPartyId)).size;
      console.log("QUALIFIED_ACTIVE_MEMBERS=" + members.length);
      if (mappings.length !== 5 || distinct !== 5) throw new Error("Five distinct canonical institution mappings required");
      console.log("PASS_FIVE_PRODUCTION_MAPS");
      const nomination = await resolveKomaasLoeNominationScope(tx, coordinator, now);
      console.log("COORDINATOR_NOMINATION_SCOPE=" + (nomination?.id === binding.id ? "QUALIFIED" : "PENDING_OR_UNAVAILABLE"));
      const reviewer = await resolveFrenchWardActionAuthorityWithClient({
        client: tx, userId: KOMAAS_FOUNDATIONAL.recipients.jamal.id,
        action: FRENCH_WARD_ACTION.REVIEW_LOE_NOMINATION,
      });
      console.log("FRENCH_WARD_REVIEW_AUTHORITY=" + (reviewer.allowed ? "QUALIFIED" : "PENDING_OR_UNAVAILABLE"));
    }, { timeout: 15000 });
  } finally {
    await client.$disconnect();
  }
}

main().catch(error => {
  const known = ["Production database and binding settings required", "Database identity mismatch",
    "Active production binding unavailable", "Five distinct canonical institution mappings required"];
  console.error("STOP: " + (error instanceof Error && known.includes(error.message) ? error.message : "Read-only production check unavailable"));
  process.exitCode = 1;
});
