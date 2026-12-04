import Link from "next/link";
import { notFound } from "next/navigation";
import { FoundationalOrientation } from "../../../../../chambers/komaas/FoundationalOrientation";
import KomaasChamberClient from "../../../../../chambers/komaas/KomaasChamberClient";
import { requireChambersAdministrator } from "../../../requireChambersAdministrator";
import styles from "../../../chambers.module.css";
import { LoePresentationPreview } from "../../../../../french-ward/loe-intake/LoePresentationPreview";

export const metadata = { robots: { index: false, follow: false } };

export default async function ChambersReviewPage({ params }: {
  params: Promise<{ surface: string }>;
}) {
  await requireChambersAdministrator();
  const { surface } = await params;
  let content;
  switch (surface) {
    case "orientation":
      content = <FoundationalOrientation
        agreementSha256={process.env.KOMAAS_FOUNDATIONAL_AGREEMENT_SHA256 ?? "Pending configured agreement digest"}
        invitationId="Preview reference"
      />;
      break;
    case "chamber":
      content = <KomaasChamberClient />;
      break;
    case "nomination":
      content = <KomaasChamberClient nominationPreview />;
      break;
    case "recipient":
      content = <LoePresentationPreview />;
      break;
    default:
      notFound();
  }

  const isChamber = surface === "chamber" || surface === "nomination";
  return <div className={isChamber ? styles.chamberReview : styles.reviewSurface}>
    <aside className={styles.previewBar}>
      <Link href="/admin/chambers/komaas">Komaas administration</Link>
      <span>Administrator preview</span>
      {surface === "nomination" && " · Open Matters to try the nomination draft fields."}
      {surface === "recipient" && " · Example institution · Submission disabled"}
    </aside>
    {content}
  </div>;
}
