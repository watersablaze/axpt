import type { ReactNode } from "react";
import type { NativePayload } from "@/domains/instruments/atelier/nativeContent";
import DocumentDesk from "./DocumentDesk";
import native from "./desk.module.css";

export default function NativePublication({ content, profile, pdfHref, previewBack, embedded, supportingFiles }: {
  content: Pick<NativePayload, "title" | "origin" | "reference" | "edition" | "blocks" | "supportingDocument">; profile: "EDITORIAL" | "FORMAL"; pdfHref?: string; previewBack?: string; embedded?: boolean; supportingFiles?: ReactNode;
}) {
  const pdf = content.supportingDocument && pdfHref;
  return (
    <DocumentDesk title={content.title} origin={content.origin} reference={content.reference} edition={content.edition}
      profile={profile} pdfHref={pdf || undefined} previewBack={previewBack} embedded={embedded} supportingFiles={supportingFiles}
      contents={content.blocks.flatMap((block, index) => block.type === "section" ? [{ id: "section-" + index, title: block.text }] : [])}>
      {content.blocks.map((block, index) => {
        const rendered = (() => {
          switch (block.type) {
            case "section": return <h2 id={"section-" + index} key={index}>{block.text}</h2>;
            case "subsection": return <h3 key={index}>{block.text}</h3>;
            case "paragraph": return <p key={index}>{block.text}</p>;
            case "byline": return <p className={native.byline} key={index}>{block.text}</p>;
            case "declaration": return <blockquote key={index}>{block.text}</blockquote>;
            case "list": {
              const List = block.ordered ? "ol" : "ul";
              return <List key={index}>{block.items.map((item, i) => <li key={i}>{item}</li>)}</List>;
            }
            case "table": return (
              <div className={native.table} key={index} tabIndex={0} role="region" aria-label={block.caption}>
                <table><caption>{block.caption}</caption>
                  <thead><tr>{block.columns.map((label, i) => <th scope="col" key={i}>{label}</th>)}</tr></thead>
                  <tbody>{block.rows.map((row, i) => (
                    <tr key={i}>{row.map((value, j) => <td key={j}>{value}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            );
            case "pathway": return (
              <ol className={native.pathway} key={index}>{block.steps.map(({ title, description }, i) =>
                <li key={i}><strong>{title}</strong><p>{description}</p></li>
              )}</ol>
            );
            case "document": return pdf ? <p key={index}><a className={native.document} href={pdf} target="_blank" rel="noreferrer">{block.label}</a></p> : null;
          }
        })();
        return embedded && rendered ? <div key={index} data-editorial-index={index}>{rendered}</div> : rendered;
      })}
    </DocumentDesk>
  );
}
