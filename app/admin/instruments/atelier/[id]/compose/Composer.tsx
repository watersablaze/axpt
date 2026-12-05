"use client";

import { useState } from "react";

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
};

const format = (value: unknown) => JSON.stringify(value, null, 2);

export default function Composer({ initial, mode, profile, revision, action, documentAvailable }: {
  initial: unknown[]; mode: "NATIVE" | "HYBRID"; profile: "EDITORIAL" | "FORMAL";
  revision: number; action: (form: FormData) => void; documentAvailable: boolean;
}) {
  const [blocks, setBlocks] = useState(() => initial.map(format));
  const [selected, setSelected] = useState<keyof typeof examples>("paragraph");
  const [bulk, setBulk] = useState("");
  const [error, setError] = useState("");
  function move(index: number, step: number) {
    setBlocks(previous => {
      const next = [...previous];
      const target = index + step;
      if (target < 0 || target >= next.length) return previous;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }
  function importBlocks() {
    try {
      const imported: unknown = JSON.parse(bulk);
      if (!Array.isArray(imported) || !imported.length || imported.length > 200) throw new Error();
      setBlocks(imported.map(format));
      setError("");
    } catch {
      setError("Paste a JSON array of 1 to 200 content blocks.");
    }
  }
  return (
    <form action={action}>
      <input type="hidden" name="revision" value={revision} />
      <input type="hidden" name="blocks" value={"[" + blocks.join(",") + "]"} />
      <label>Representation
        <select name="mode" defaultValue={mode}>
          <option value="NATIVE" disabled={documentAvailable}>Native</option><option value="HYBRID">Hybrid</option>
        </select>
      </label>
      <label>Presentation profile
        <select name="profile" defaultValue={profile}><option value="EDITORIAL">Editorial</option><option value="FORMAL">Formal</option></select>
      </label>
      <label>Block type
        <select value={selected} onChange={event => setSelected(event.target.value as keyof typeof examples)}>
          {Object.keys(examples).map(key => <option key={key}>{key}</option>)}
        </select>
      </label>
      <button type="button" disabled={blocks.length >= 200} onClick={() => setBlocks([...blocks, format(examples[selected])])}>Insert block</button>
      {blocks.map((block, index) => (
        <fieldset key={index}>
          <legend>Block {index + 1}</legend>
          <label>Structured text
            <textarea rows={4} value={block} onChange={event => {
              const value = event.target.value;
              setBlocks(current => current.map((entry, i) => i === index ? value : entry));
            }} />
          </label>
          <button type="button" disabled={!index} onClick={() => move(index, -1)}>Move up</button>{" "}
          <button type="button" disabled={index === blocks.length - 1} onClick={() => move(index, 1)}>Move down</button>{" "}
          <button type="button" onClick={() => setBlocks(blocks.filter((_, i) => i !== index))}>Remove</button>
        </fieldset>
      ))}
      <details>
        <summary>Import structured text</summary>
        <label>JSON array of content blocks <textarea rows={6} value={bulk} onChange={event => setBulk(event.target.value)} /></label>
        <button type="button" onClick={importBlocks}>Replace blocks from import</button>
      </details>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={!blocks.length}>Save and preview</button>
    </form>
  );
}
