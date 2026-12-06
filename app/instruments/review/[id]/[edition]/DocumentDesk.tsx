import type { ReactNode } from "react";
import styles from "./desk.module.css";

export default function DocumentDesk({ title, origin, reference, edition, profile = "FORMAL", contents = [], pdfHref, previewBack, children }: {
  title: string; origin: string; reference: string; edition: number; profile?: "EDITORIAL" | "FORMAL";
  contents?: { id: string; title: string }[]; pdfHref?: string; previewBack?: string; children?: ReactNode;
}) {
  return (
    <main className={styles.desk} data-profile={profile}>
      <div className={styles.bar}>
        <span>AXPT / Document Desk</span>
        {previewBack && <a href={previewBack}>Exit administrator preview</a>}
      </div>
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <p className={styles.origin}>{origin}</p>
          <p>{reference}<br />Edition {String(edition).padStart(2, "0")}</p>
          {pdfHref && <a className={styles.document} href={pdfHref} target="_blank" rel="noreferrer">Open full PDF ↗</a>}
          {contents.length > 0 && <nav aria-label="Document contents">
            <h2>Contents</h2>
            <ul>{contents.map(section => <li key={section.id}><a href={"#" + section.id}>{section.title}</a></li>)}</ul>
          </nav>}
        </aside>
        <article className={styles.paper}>
          <header><h1>{title}</h1></header>
          {children ?? <p>{pdfHref ? "Review the exact edition in its original PDF format." : "The edition PDF is unavailable."}</p>}
        </article>
      </div>
    </main>
  );
}
