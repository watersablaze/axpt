import styles from "./review.module.css";

export default function JvcReview({ pdfPath }: { pdfPath?: string }) {
  return (
    <article className={styles.review} aria-labelledby="jvc-review-title">
      <header>
        <p className={styles.edition}>JVC · Edition 01</p>
        <h1 id="jvc-review-title">Joint Venture &amp; Business Cooperation Agreement</h1>
        <p>Restricted to commercial deliberation. Access does not constitute contractual acceptance, ownership participation, or transaction authorization.</p>
        {pdfPath ? (
          <a className={styles.open} href={pdfPath}>Open Edition 01 PDF</a>
        ) : (
          <p className={styles.placeholder}>Presentation preview only. The PDF is omitted.</p>
        )}
      </header>
      {pdfPath && <iframe className={styles.document} src={pdfPath} title="JVC agreement, Edition 01 PDF" />}
    </article>
  );
}
