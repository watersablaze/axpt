import { notFound, redirect } from "next/navigation";

import { getPrincipal } from "@/domains/auth/getPrincipal";
import { JVC_EDITION_01, JVC_LOGIN_PATH, JVC_REVIEW_PATH } from "@/domains/institutional-access/jvcEdition01";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { prisma } from "@/infrastructure/db/prisma";
import styles from "./review.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "JVC · Edition 01 | AXPT",
  robots: { index: false, follow: false },
};

export default async function JvcReviewPage() {
  const principal = await getPrincipal();
  if (!principal?.userId || !principal.email) redirect(JVC_LOGIN_PATH);
  const access = await resolveInstitutionalAccessWithClient({
    client: prisma,
    identity: { userId: principal.userId, email: principal.email },
    ...JVC_EDITION_01,
  });
  if (!access.allowed) notFound();

  const pdf = JVC_REVIEW_PATH + "/pdf";
  return (
    <main className={styles.review}>
      <header>
        <p className={styles.edition}>Restricted partner review · Edition 01</p>
        <h1>Joint Venture &amp; Business Cooperation Agreement</h1>
        <p>Access is for commercial deliberation only and does not constitute contractual acceptance, ownership participation, or transaction authorization.</p>
        <a className={styles.open} href={pdf}>Open Edition 01 PDF</a>
      </header>
      <iframe className={styles.document} src={pdf} title="JVC agreement, Edition 01 PDF" />
    </main>
  );
}
