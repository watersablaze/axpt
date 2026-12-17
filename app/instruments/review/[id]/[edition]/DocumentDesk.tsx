import Image from "next/image";
import type { ReactNode } from "react";
import ReadingContents from "./ReadingContents";
import styles from "./desk.module.css";

export default function DocumentDesk({ title, subtitle, origin, reference, edition, profile = "FORMAL", instrumental = false, contents = [], pdfHref, previewBack, embedded = false, children, supportingFiles }: {
  title: string; subtitle?: string; origin: string; reference: string; edition: number; profile?: "EDITORIAL" | "FORMAL" | "DOCUMENTARY"; instrumental?: boolean;
  contents?: { id: string; title: string }[]; pdfHref?: string; previewBack?: string; embedded?: boolean; children?: ReactNode; supportingFiles?: ReactNode;
}) {
  const documentary = profile === "DOCUMENTARY";
  const institutionalHeader = instrumental || documentary;
  const frenchWard = documentary && origin === "French-Ward, Inc.";
  const Container = embedded ? "div" : "main";
  return (
    <Container className={styles.desk} data-embedded={embedded || undefined} data-profile={profile} data-treatment={instrumental && !documentary ? "INSTRUMENTAL" : undefined}>
      {!embedded && <div className={styles.bar}>
        <span>AXPT / Document Desk</span>
        {previewBack && <a href={previewBack}>Exit administrator preview</a>}
      </div>}
      <div className={styles.layout}>
        <aside className={styles.sidebar} data-has-pdf={Boolean(pdfHref)}>
          {!embedded && <>
            <p className={styles.origin}>{origin}</p>
            <p>{reference}<br />Edition {String(edition).padStart(2, "0")}</p>
          </>}
          {pdfHref && <a className={styles.document} href={pdfHref} target="_blank" rel="noreferrer">Open full PDF ↗</a>}
          {contents.length > 0 && <ReadingContents contents={contents} />}
        </aside>
        <article className={styles.paper}>
          {institutionalHeader ? (
            <header className={styles.instrumentHeader}>
              <div className={styles.instrumentMasthead}>
                {frenchWard ? <strong className={styles.documentaryIdentity}>
                  <Image src="/FW/french-ward_V3.2.png" width={40} height={40} alt="" />{origin}
                </strong> : <span>{origin}</span>}
                <span>AXPT / I—STUDIO</span>
              </div>
              <h1>{title}</h1>
              {subtitle && <p className={styles.contractSubtitle}>{subtitle}</p>}
              <dl className={styles.instrumentIdentity}>
                <div>
                  <dt>Instrument reference</dt>
                  <dd>{reference}</dd>
                </div>
                <div>
                  <dt>Edition</dt>
                  <dd>{String(edition).padStart(2, "0")}</dd>
                </div>
              </dl>
            </header>
          ) : !embedded && <header><h1>{title}</h1></header>}
          {children ?? <p>{pdfHref ? "Review the exact edition in its original PDF format." : "The edition PDF is unavailable."}</p>}
          {supportingFiles}
        </article>
      </div>
    </Container>
  );
}
