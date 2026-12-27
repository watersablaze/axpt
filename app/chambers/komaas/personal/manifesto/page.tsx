import { notFound } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { readKomaasPersonalRecipientSession } from "@/domains/auth/recipientEntrance/recipientSessionReader";
import {
  parseManifestoBinding,
  verifiedManifestoManuscript,
} from "@/domains/institutions/french-ward/commercial/loe/manifestoReception";
import ManifestoScroll from "../../manifesto/ManifestoScroll";
import { manifestoEdition } from "../../manifesto/manifestoEdition";
import styles from "../../personal-reception.module.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function PersonalManifestoPage() {
  const reception = await readKomaasPersonalRecipientSession();

  if (!reception?.foundation ||
      reception.foundation.stage !== "ACKNOWLEDGED") notFound();

  const edition = await (async () => {
    try {
      const binding = parseManifestoBinding({
        reference: process.env.ECN_MANIFESTO_REFERENCE,
        edition: 1,
        versionId: process.env.ECN_MANIFESTO_VERSION_ID,
        digest: process.env.ECN_MANIFESTO_PUBLICATION_DIGEST,
      });

      return manifestoEdition(
        await verifiedManifestoManuscript(prisma, binding)
      );
    } catch {
      return null;
    }
  })();

  if (!edition) notFound();

  const current = await readKomaasPersonalRecipientSession();

  if (!current?.foundation ||
      current.foundation.stage !== "ACKNOWLEDGED" ||
      current.foundation.invitationId !== reception.foundation.invitationId ||
      current.foundation.agreementSha256 !== reception.foundation.agreementSha256) {
    notFound();
  }

  return <div className={styles.documentSurface}>
    <nav className={styles.documentNav} aria-label="Personal documentary reception">
      <a href="/chambers/komaas">Return to your Chamber</a>
    </nav>
    <ManifestoScroll edition={edition} readingContext="personal" />
  </div>;
}
