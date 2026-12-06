import NativePublication from "./NativePublication";
import { readNativePayload } from "@/domains/instruments/atelier/nativeContent";
import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { getEdition, isIssued, editionResource } from "@/domains/instruments/atelier/commands";
import { atelierLogin, atelierRecipient, atelierRecipientPattern } from "@/domains/instruments/atelier/paths";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import ArpOrientation from "./ArpOrientation";
import styles from "./review.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Institutional document review | AXPT", robots: { index: false, follow: false } };

export default async function RecipientReview({ params }: { params: Promise<{ id: string; edition: string }> }) {
  const { id, edition } = await params;
  const number = Number(edition);
  const path = atelierRecipient(id, number);
  if (!atelierRecipientPattern.test(path) || edition !== String(number)) notFound();
  const actor = await getPrincipal();
  if (!actor?.userId || !actor.email) redirect(atelierLogin(id, number));
  const access = await resolveInstitutionalAccessWithClient({
    client: prisma, identity: actor, ...editionResource(id, number), action: "VIEW",
  });
  if (!access.allowed) notFound();
  const record = await getEdition(prisma, id, number);
  if (!record || !isIssued(record)) notFound();
  if (record.instrument.reference === "FWI-26-RP-PO" && record.version.number === 1) {
    return <ArpOrientation publicationHref={path + "/pdf"} />;
  }

  if (record.publication) {
    return <main><NativePublication content={readNativePayload(record.publication)} profile={record.publication.profile} pdfHref={path + "/pdf"} /></main>;
  }

  const pdf = path + "/pdf";

  return (
    <main className={styles.desk}>
      <div className={styles.shell}>
        <header className={styles.masthead}>
          <div>
            <p className={styles.label}>Originating institution</p>
            <p className={styles.origin}>{record.origin.displayName}</p>
          </div>
          <span className={styles.brand}>AXPT <span>Document Desk</span></span>
        </header>

        <section className={styles.document} aria-labelledby="instrument-title">
          <div className={styles.heading}>
            <div>
              <p className={styles.status}>Authorized review</p>
              <h1 id="instrument-title">{record.instrument.title}</h1>
              <dl className={styles.details}>
                <div><dt>Reference</dt><dd>{record.instrument.reference}</dd></div>
                <div><dt>Edition</dt><dd>{String(number).padStart(2, "0")}</dd></div>
              </dl>
            </div>
          </div>
          <footer className={styles.actions}>
            <a className={styles.open} href={pdf} target="_blank" rel="noopener noreferrer">
              Open full PDF <span aria-hidden="true">↗</span>
              <span className={styles.screenReader}> (opens in a new tab)</span>
            </a>
          </footer>
        </section>
      </div>
    </main>
  );
}
