import type { ReactNode } from "react";
import type { NativePayload } from "@/domains/instruments/atelier/nativeContent";
import DocumentDesk from "./DocumentDesk";
import native from "./desk.module.css";

export default function NativePublication({ content, profile, pdfHref, previewBack, embedded, supportingFiles }: {
  content: Pick<NativePayload, "title" | "origin" | "reference" | "edition" | "blocks" | "supportingDocument">; profile: "EDITORIAL" | "FORMAL" | "DOCUMENTARY"; pdfHref?: string; previewBack?: string; embedded?: boolean; supportingFiles?: ReactNode;
}) {
  const pdf = content.supportingDocument && pdfHref;
  const instrumental =
    content.reference === "FW-CR-2026-001" ||
    content.reference === "FW-SCO-2026-001";
  const documentary = profile === "DOCUMENTARY";
  const first = content.blocks[0];
  const heading = documentary && first?.type === "byline" && first.subtitle ? first : null;
  const sectionTitles = new Map<number, string>();
  content.blocks.forEach((block, index) => {
    if (block.type === "section") sectionTitles.set(index, documentary && !/^\d+[.)\s/]/u.test(block.text)
      ? (sectionTitles.size + 1) + ". " + block.text : block.text);
  });
  return (
    <DocumentDesk title={heading?.text ?? content.title} subtitle={heading?.subtitle} origin={content.origin} reference={content.reference} edition={content.edition}
      profile={profile} instrumental={instrumental} pdfHref={pdf || undefined} previewBack={previewBack} embedded={embedded} supportingFiles={supportingFiles}
      contents={Array.from(sectionTitles, ([index, title]) => ({ id: "section-" + index, title }))}>
      {content.blocks.map((block, index) => {
        if (index === 0 && heading) return null;
        const rendered = (() => {
          switch (block.type) {
            case "section": {
              const indexed = instrumental
                ? block.text.match(/^(\d+)\s*\/\s*(.+)$/u)
                : null;

              return indexed ? (
                <h2 id={"section-" + index} key={index}
                  className={native.instrumentSection}>
                  <span className={native.instrumentIndex}>
                    {indexed[1]}
                  </span>
                  <span>{indexed[2]}</span>
                </h2>
              ) : (
                <h2 id={"section-" + index} key={index}>
                  {sectionTitles.get(index)}
                </h2>
              );
            }
            case "subsection": return <h3 key={index}>{block.text}</h3>;
            case "paragraph": return instrumental &&
              (
                block.text.startsWith("Internal review signature:") ||
                block.text.startsWith("Authorized signature:")
              ) ? (
                <p className={native.approvalField} key={index}>
                  {block.text}
                </p>
              ) : <p key={index}>{block.text}</p>;
            case "byline": return <p className={native.byline} key={index}>{block.text}</p>;
            case "declaration": return instrumental ? (
              <div className={native.instrumentNotice}
                role="note" key={index}>{block.text}</div>
            ) : <blockquote key={index}>{block.text}</blockquote>;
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
                <li key={i}><strong>{documentary ? title.replace(/^\d+[.)]\s+/u, "") : title}</strong><p>{description}</p></li>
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
