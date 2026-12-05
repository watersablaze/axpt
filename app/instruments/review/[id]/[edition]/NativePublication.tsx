import type { NativePayload } from "@/domains/instruments/atelier/nativeContent";
import styles from "./review.module.css";
import native from "./native.module.css";

export default function NativePublication({ content, profile, pdfHref }: {
  content: NativePayload; profile: "EDITORIAL" | "FORMAL"; pdfHref?: string;
}) {
  const pdf = content.supportingDocument && pdfHref;
  return (
    <article className={styles.review + " " + native.publication} data-profile={profile}>
      <header>
        <p className={native.origin}>{content.origin}</p>
        <h1>{content.title}</h1>
        <p>{content.reference} · Edition {String(content.edition).padStart(2, "0")}</p>
        {pdf && <p><a href={pdf}>Open supporting PDF</a></p>}
      </header>
      {content.blocks.map((block, index) => {
        switch (block.type) {
          case "section": return <h2 key={index}>{block.text}</h2>;
          case "subsection": return <h3 key={index}>{block.text}</h3>;
          case "paragraph": return <p key={index}>{block.text}</p>;
          case "byline": return <p className={native.byline} key={index}>{block.text}</p>;
          case "declaration": return <blockquote key={index}>{block.text}</blockquote>;
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return <List key={index}>{block.items.map((item, i) => <li key={i}>{item}</li>)}</List>;
          }
          case "table": return (
            <div className={native.table} key={index}>
              <table><caption>{block.caption}</caption>
                <thead><tr>{block.columns.map((label, i) => <th scope="col" key={i}>{label}</th>)}</tr></thead>
                <tbody>{block.rows.map((row, i) => (
                  <tr key={i}>{row.map((value, j) => <td key={j}>{value}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
          );
          case "pathway": return (
            <ol key={index}>{block.steps.map(({ title, description }, i) =>
              <li key={i}><strong>{title}</strong><p>{description}</p></li>
            )}</ol>
          );
          case "document": return pdf ? <p key={index}><a href={pdf}>{block.label}</a></p> : null;
        }
      })}
    </article>
  );
}
