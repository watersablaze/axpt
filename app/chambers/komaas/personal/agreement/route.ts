import {
  readKomaasPersonalRecipientSession,
} from "@/domains/auth/recipientEntrance/recipientSessionReader";
import {
  getEdition, isIssued,
} from "@/domains/instruments/atelier/commands";
import {
  atelierPrisma as prisma,
} from "@/domains/instruments/atelier/db";
import {
  readNativePayload,
} from "@/domains/instruments/atelier/nativeContent";
import {
  readPrivateEditionArtifact,
} from "@/domains/instruments/studio-room/artifactStorage";
import {
  respondEditionArtifact,
  type EditionArtifact,
} from "@/domains/instruments/studio-room/editionArtifact";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const AGREEMENT = {
  governingReference: "KG-FWI-PA-2026-001",
  publicationReference: "FW-KG-PA-DOC-2026-001",
  edition: 1,
  sha256:
    "f0bbdd3251888f3a5ff825429113dd8a71a8dc987b04921199f04eb482130bb9",
  publicationDigest:
    "cf85fdb2d1ad73f69c1553d00bc0692b8ee81ea2ebf618aaf86da299350dd95b",
  byteLength: 363642,
} as const;

function deny(status: number) {
  return new Response(null, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

export async function GET(request: Request) {
  let invitationId: string | undefined;

  try {
    return await respondEditionArtifact(
      request,

      async (): Promise<EditionArtifact | null> => {
        const reception =
          await readKomaasPersonalRecipientSession();

        const foundation = reception?.foundation;

        if (
          !foundation?.invitationId ||
          foundation.agreementSha256 !== AGREEMENT.sha256 ||
          (
            foundation.stage !== "INVITED" &&
            foundation.stage !== "ACKNOWLEDGED"
          ) ||
          (
            invitationId !== undefined &&
            invitationId !== foundation.invitationId
          )
        ) return null;

        invitationId = foundation.invitationId;

        const governing =
          await prisma.institutionalInstrument.findUnique({
            where: {
              reference: AGREEMENT.governingReference,
            },
          });

        if (
          !governing ||
          governing.kind !== "COOPERATION_FRAMEWORK" ||
          governing.currentVersion !== 1 ||
          !["EXECUTED", "ACTIVE"].includes(governing.status)
        ) return null;

        const evidence =
          await prisma.instrumentEvidence.findUnique({
            where: {
              id: "komaas-agreement-" +
                AGREEMENT.sha256.slice(0, 32),
            },
          });

        if (
          !evidence ||
          evidence.instrumentId !== governing.id ||
          evidence.evidenceType !== "DOCUMENT" ||
          evidence.subjectType !== "INSTRUMENT" ||
          evidence.subjectId !== governing.id ||
          evidence.contentHash !== AGREEMENT.sha256 ||
          evidence.recordedAt > new Date()
        ) return null;

        const document =
          await prisma.institutionalInstrument.findUnique({
            where: {
              reference: AGREEMENT.publicationReference,
            },
          });

        if (!document) return null;

        const current = await getEdition(
          prisma,
          document.id,
          AGREEMENT.edition,
        );

        if (
          !current ||
          !isIssued(current) ||
          current.instrument.reference !==
            AGREEMENT.publicationReference ||
          !current.version.issuedAt
        ) return null;

        const publication =
          await prisma.instrumentNativePublication.findUnique({
            where: {
              versionId: current.version.id,
            },
          });

        if (
          !publication?.sealedAt ||
          publication.digest !== AGREEMENT.publicationDigest ||
          publication.sealedAt.getTime() !==
            current.version.issuedAt.getTime()
        ) return null;

        const payload = readNativePayload(publication);

        if (
          payload.instrumentId !== document.id ||
          payload.reference !== AGREEMENT.publicationReference ||
          payload.edition !== AGREEMENT.edition
        ) return null;

        const records = await prisma.$queryRaw<EditionArtifact[]>`
          SELECT
            id,
            "versionId",
            "storageKey",
            "mediaType",
            "byteLength",
            sha256,
            label
          FROM "InstrumentEditionArtifact"
          WHERE "versionId" = ${current.version.id}
            AND "sealedAt" = ${current.version.issuedAt}
            AND sha256 = ${AGREEMENT.sha256}
            AND "byteLength" = ${AGREEMENT.byteLength}
            AND "mediaType" = 'application/pdf'
          LIMIT 2
        `;

        return records.length === 1 ? records[0] : null;
      },

      readPrivateEditionArtifact,
    );
  } catch {
    return deny(503);
  }
}
