"use client";

import { useRef, useState } from "react";
import type { NativePayload } from "@/domains/instruments/atelier/nativeContent";
import { nativeBlocks } from "@/domains/instruments/atelier/nativeBlocks";
import { importFormattedText } from "./editorialImport";
import styles from "../../atelier.module.css";

type Block = NativePayload["blocks"][number];

const examples = {
  section: { type: "section", text: "Section title" },
  subsection: { type: "subsection", text: "Subsection title" },
  paragraph: { type: "paragraph", text: "Paragraph text" },
  byline: { type: "byline", text: "Institutional byline" },
  declaration: { type: "declaration", text: "Declaration text" },
  list: { type: "list", ordered: false, items: ["List item"] },
  table: { type: "table", caption: "Reference table", columns: ["Term", "Description"], rows: [["Term", "Description"]] },
  pathway: { type: "pathway", steps: [{ title: "Stage", description: "Description" }] },
  document: { type: "document", label: "Open admitted PDF" },
} satisfies Record<Block["type"], Block>;

const names: Record<Block["type"], string> = {
  section: "Section", subsection: "Subsection", paragraph: "Paragraph", byline: "Byline",
  declaration: "Declaration", list: "List", table: "Reference table", pathway: "Pathway", document: "Supporting PDF",
};

function BlockFields({ block, update }: { block: Block; update: (block: Block) => void }) {
  switch (block.type) {
    case "document":
      return <label>Link label <input value={block.label} onChange={event => update({ ...block, label: event.target.value })} /></label>;
    case "list":
      return <>
        <label><span><input type="checkbox" checked={block.ordered} onChange={event => update({ ...block, ordered: event.target.checked })} /> Numbered list</span></label>
        <label>Items, one per line <textarea rows={4} value={block.items.join("\n")}
          onChange={event => update({ ...block, items: event.target.value.split("\n") })} /></label>
      </>;
    case "table":
      return <>
        <label>Caption <input value={block.caption} onChange={event => update({ ...block, caption: event.target.value })} /></label>
        <div className={styles.tableEditor}>
          <table>
            <thead><tr>{block.columns.map((column, index) => <th key={index} scope="col">
              <input aria-label={`Column ${index + 1} heading`} value={column}
                onChange={event => update({ ...block, columns: block.columns.map((value, i) => i === index ? event.target.value : value) })} />
              {block.columns.length > 1 && <button type="button" onClick={() => update({ ...block,
                columns: block.columns.filter((_, i) => i !== index), rows: block.rows.map(row => row.filter((_, i) => i !== index)),
              })}>Remove column {index + 1}</button>}
            </th>)}<th scope="col">Row actions</th></tr></thead>
            <tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>
              {row.map((cell, columnIndex) => <td key={columnIndex}>
                <textarea rows={2} aria-label={`Row ${rowIndex + 1}, column ${columnIndex + 1}`} value={cell}
                  onChange={event => update({ ...block, rows: block.rows.map((values, r) =>
                    r === rowIndex ? values.map((value, c) => c === columnIndex ? event.target.value : value) : values) })} />
              </td>)}
              <td><button type="button" disabled={block.rows.length === 1}
                onClick={() => update({ ...block, rows: block.rows.filter((_, i) => i !== rowIndex) })}>Remove row {rowIndex + 1}</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className={styles.editorActions}>
          <button type="button" disabled={block.columns.length >= 8} onClick={() => update({ ...block,
            columns: [...block.columns, ""], rows: block.rows.map(row => [...row, ""]),
          })}>Add column</button>
          <button type="button" disabled={block.rows.length >= 100}
            onClick={() => update({ ...block, rows: [...block.rows, block.columns.map(() => "")] })}>Add row</button>
        </div>
      </>;
    case "pathway":
      return <>
        {block.steps.map((step, index) => (
          <div className={styles.editorStep} key={index}>
            <label>Stage {index + 1} title <input value={step.title} onChange={event => update({ ...block, steps: block.steps.map((value, i) =>
              i === index ? { ...value, title: event.target.value } : value) })} /></label>
            <label>Stage {index + 1} description <textarea rows={2} value={step.description} onChange={event => update({ ...block, steps: block.steps.map((value, i) =>
              i === index ? { ...value, description: event.target.value } : value) })} /></label>
            <button type="button" disabled={block.steps.length === 1}
              onClick={() => update({ ...block, steps: block.steps.filter((_, i) => i !== index) })}>Remove stage {index + 1}</button>
          </div>
        ))}
        <button type="button" disabled={block.steps.length >= 30}
          onClick={() => update({ ...block, steps: [...block.steps, { title: "", description: "" }] })}>Add stage</button>
      </>;
    default:
      return block.type === "paragraph" || block.type === "declaration"
        ? <label>Text <textarea rows={4} value={block.text} onChange={event => update({ ...block, text: event.target.value })} /></label>
        : <label>Text <input value={block.text} onChange={event => update({ ...block, text: event.target.value })} /></label>;
  }
}

export default function Composer({ initial, mode, profile, revision, action, documentAvailable }: {
  initial: Block[]; mode: "NATIVE" | "HYBRID"; profile: "EDITORIAL" | "FORMAL";
  revision: number; action: (form: FormData) => void; documentAvailable: boolean;
}) {
  const nextId = useRef(initial.length);
  const [entries, setEntries] = useState(() => initial.map((block, id) => ({ id, block })));
  const [selected, setSelected] = useState<Block["type"]>("paragraph");
  const [position, setPosition] = useState("end");
  const [bulk, setBulk] = useState("");
  const [advanced, setAdvanced] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function move(index: number, offset: number) {
    const next = [...entries];
    const target = index + offset;
    if (!next[target]) return;
    [next[index], next[target]] = [next[target], next[index]];
    setEntries(next);
    setNotice(`Element moved to position ${target + 1}.`);
  }

  function appendImport(input: string, format: "TEXT" | "JSON") {
    try {
      if (new TextEncoder().encode(input).length > 192 * 1024) throw new Error();
      const parsed = nativeBlocks.parse(format === "JSON" ? JSON.parse(input) : importFormattedText(input));
      if (entries.length + parsed.length > 200) {
        setError("An edition can contain up to 200 elements.");
        return;
      }
      setEntries([...entries, ...parsed.map(block => ({ id: nextId.current++, block }))]);
      setError("");
      setNotice(`Added ${parsed.length} elements to the draft.`);
      if (format === "JSON") setAdvanced(""); else setBulk("");
    } catch {
      setError(format === "JSON" ? "Use a valid JSON array of editorial elements." : "Check the formatted text and element length limits.");
    }
  }

  const blocks = entries.map(entry => entry.block);
  const serialized = JSON.stringify(blocks);
  return (
    <form action={action} onSubmit={event => {
      const validation = nativeBlocks.safeParse(blocks);
      if (!validation.success || new TextEncoder().encode(serialized).length > 192 * 1024) {
        event.preventDefault();
        const path = validation.success ? undefined : validation.error.issues[0]?.path[0];
        setError(typeof path === "number" ? `Check element ${path + 1} for missing or oversized fields.` : "Check the number and total size of the elements.");
        document.getElementById("editor-error")?.focus();
      }
    }}>
      <input type="hidden" name="revision" value={revision} />
      <input type="hidden" name="blocks" value={serialized} />
      <div className={styles.fields}>
        <label>Representation
          <select name="mode" defaultValue={mode}>
            <option value="NATIVE" disabled={documentAvailable}>Native</option><option value="HYBRID">Hybrid</option>
          </select>
        </label>
        <label>Presentation profile
          <select name="profile" defaultValue={profile}><option value="EDITORIAL">Editorial</option><option value="FORMAL">Formal</option></select>
        </label>
      </div>
      <details className={styles.editorPanel}>
        <summary>Import formatted text</summary>
        <p>Use # or ## for sections, ### for subsections, - or 1. for lists, and &gt; for declarations. Separate paragraphs with blank lines.</p>
        <label>Formatted text <textarea rows={6} value={bulk} onChange={event => setBulk(event.target.value)} /></label>
        <button type="button" onClick={() => appendImport(bulk, "TEXT")}>Add formatted text to draft</button>
      </details>
      <details className={styles.editorPanel}>
        <summary>Advanced JSON import</summary>
        <label>JSON array of content elements <textarea rows={6} value={advanced} onChange={event => setAdvanced(event.target.value)} /></label>
        <button type="button" onClick={() => appendImport(advanced, "JSON")}>Add JSON elements to draft</button>
      </details>
      <div className={styles.fields}>
        <label>Element type <select value={selected} onChange={event => setSelected(event.target.value as Block["type"])}>
          {Object.entries(names).map(([key, name]) => <option key={key} value={key} disabled={key === "document" && !documentAvailable}>{name}</option>)}
        </select></label>
        <label>Insert before <select value={position} onChange={event => setPosition(event.target.value)}>
          <option value="end">End of draft (append)</option>
          {entries.map(({ id, block }, index) => <option key={id} value={id}>{index + 1}. {names[block.type]}</option>)}
        </select></label>
        <button type="button" disabled={entries.length >= 200} onClick={() => {
          const index = entries.findIndex(entry => String(entry.id) === position);
          const next = [...entries];
          next.splice(index < 0 ? entries.length : index, 0, { id: nextId.current++, block: examples[selected] });
          setEntries(next);
          setNotice(`${names[selected]} inserted.`);
        }}>Insert element</button>
      </div>
      {entries.map(({ id, block }, index) => (
        <fieldset className={styles.editorPanel} key={id}>
          <legend>{index + 1}. {names[block.type]}</legend>
          <BlockFields block={block} update={updated => setEntries(current => current.map(entry => entry.id === id ? { id, block: updated } : entry))} />
          <div className={styles.editorActions}>
            <button type="button" aria-label={`Move element ${index + 1} up`} disabled={!index} onClick={() => move(index, -1)}>Move up</button>
            <button type="button" aria-label={`Move element ${index + 1} down`} disabled={index === entries.length - 1} onClick={() => move(index, 1)}>Move down</button>
            <button type="button" aria-label={`Remove element ${index + 1}`} onClick={() => {
              setEntries(entries.filter(entry => entry.id !== id));
              if (position === String(id)) setPosition("end");
              setNotice(`${names[block.type]} removed.`);
            }}>Remove</button>
          </div>
        </fieldset>
      ))}
      <div id="editor-error" tabIndex={-1} role="alert">{error}</div>
      {notice && <p role="status">{notice}</p>}
      <button type="submit" disabled={!entries.length}>Save and preview</button>
    </form>
  );
}
