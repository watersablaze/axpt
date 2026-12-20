"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import NativePublication from "../../../../../instruments/review/[id]/[edition]/NativePublication";
import canvas from "./canvas.module.css";
import type { NativePayload } from "@/domains/instruments/atelier/nativeContent";
import { nativeBlocks } from "@/domains/instruments/atelier/nativeBlocks";
import { headingIds, outlineFor, openRecovery, sealRecovery, type Entry, type Recovery, type RecoveryBinding } from "./draftRecovery";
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
    case "byline":
      return <>
        <label>{block.subtitle ? "Document heading" : "Byline"} <input value={block.text} onChange={event => update({ ...block, text: event.target.value })} /></label>
        <label>Document subtitle (first element only) <input maxLength={191} value={block.subtitle ?? ""}
          onChange={event => update({ ...block, subtitle: event.target.value || undefined })} /></label>
      </>;
    default:
      return block.type === "paragraph" || block.type === "declaration"
        ? <label>Text <textarea rows={4} value={block.text} onChange={event => update({ ...block, text: event.target.value })} /></label>
        : <label>Text <input value={block.text} onChange={event => update({ ...block, text: event.target.value })} /></label>;
  }
}

// Same-tab memory fallback when browser persistence is unavailable.
const memoryDrafts = new Map<string, { key: string; expires: number; draft: Recovery }>();
function labelFor(block: Block) {
  const text = "text" in block ? block.text : "caption" in block ? block.caption : "label" in block ? block.label : "";
  return text.trim().slice(0, 64) || names[block.type];
}

function SaveButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={disabled || pending}>{pending ? "Saving…" : "Save draft"}</button>;
}

export function RecipientReviewLink({ href }: { href: string }) {
  const [message, setMessage] = useState("");
  return <div className={canvas.reviewActions}>
    <Link href={href} prefetch={false}>Recipient review link</Link>
    <button type="button" onClick={async () => {
      try {
        await navigator.clipboard.writeText(new URL(href, window.location.origin).href);
        setMessage("Link copied");
      } catch {
        setMessage("Use Copy Link on the recipient review link.");
      }
    }}>Copy link</button>
    {message && <span role="status">{message}</span>}
  </div>;
}

export default function Composer({ initial, mode, profile, revision, action, edition, pdf, savedPreviewHref, savedReview, preliminaryReview, initialTerritory, needsDocumentBinding, recoveryBinding, history, workspaceHref, registerHref }: {
  initial: Block[]; mode: "NATIVE" | "HYBRID"; profile: "EDITORIAL" | "FORMAL" | "DOCUMENTARY"; revision: number;
  recoveryBinding?: RecoveryBinding; history?: ReactNode; workspaceHref: string; registerHref: string;
  action: (form: FormData) => void;
  edition: Pick<NativePayload, "title" | "origin" | "reference" | "edition">;
  pdf?: { href: string; binding: NonNullable<NativePayload["supportingDocument"]> };
  savedPreviewHref?: string; savedReview?: ReactNode; preliminaryReview?: ReactNode; needsDocumentBinding?: boolean;
  initialTerritory?: "review";
}) {
  const [territory, setTerritory] = useState<"composition" | "review" | "issuance" | "history">(initialTerritory ?? "composition");
  useEffect(() => { if (initialTerritory) setTerritory(initialTerritory); }, [initialTerritory]);
  const inComposition = territory === "composition";
  const [surface, setSurface] = useState<"split" | "compose" | "read">("split");
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const reading = useRef<HTMLDivElement>(null);
  const nextId = useRef(initial.length);
  const editor = useRef<HTMLHeadingElement>(null);
  const [entries, setEntries] = useState(() => initial.map((block, id) => ({ id, block })));
  const [editing, setEditing] = useState<number | undefined>(initial.length ? 0 : undefined);
  const [collapsed, setCollapsed] = useState<number[]>(() => headingIds(entries));
  const [insertType, setInsertType] = useState<Block["type"]>("paragraph");
  const [position, setPosition] = useState("end");
  const [representation, setRepresentation] = useState(mode);
  const [presentation, setPresentation] = useState(profile);
  const [bulk, setBulk] = useState("");
  const [advanced, setAdvanced] = useState("");
  const [importReview, setImportReview] = useState<{ blocks: Block[]; format: "TEXT" | "JSON"; replaceAll: boolean }>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [checkpoint, setCheckpoint] = useState<"pending" | "protected" | "memory" | "unavailable" | "none">("none");

  const outline = outlineFor(entries);
  const selectedIndex = entries.findIndex(entry => entry.id === editing);
  const selected = entries[selectedIndex];
  const blocks = entries.map(entry => entry.block);
  const serialized = JSON.stringify(blocks);
  const dirty = serialized !== JSON.stringify(initial) || representation !== mode || presentation !== profile;

  const hasWork = dirty || Boolean(bulk.trim() || advanced.trim());

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        if (!recoveryBinding) { if (active) setCheckpoint("unavailable"); return; }
        const remembered = memoryDrafts.get(recoveryBinding.slot);
        const fromMemory = remembered?.key === recoveryBinding.key && remembered.expires > Date.now() &&
          remembered.draft.revision === revision ? remembered.draft : undefined;
        let recovered = fromMemory;
        let protectedTab = false;
        if (!recovered) {
          const stored = sessionStorage.getItem(recoveryBinding.slot);
          if (!stored) return;
          recovered = await openRecovery(recoveryBinding, stored);
          protectedTab = true;
        }
        if (!active || !recovered) return;
        const restored = recovered;
        setEntries(restored.entries);
        setEditing(restored.editing);
        setCollapsed(headingIds(restored.entries).filter(id => !outlineFor(restored.entries)
          .find(entry => entry.id === restored.editing)?.ancestors.includes(id)));
        setRepresentation(restored.mode);
        setPresentation(restored.profile);
        setBulk(restored.bulk);
        setAdvanced(restored.advanced);
        nextId.current = Math.max(-1, ...restored.entries.map(entry => entry.id)) + 1;
        setNotice("Unsaved work restored in this browser tab. Save explicitly to persist.");
        setCheckpoint(protectedTab ? "protected" : "memory");
      } catch {
        if (!active) return;
        // Never apply unreadable or superseded recovery. Storage failures must
        // not disable editing or canonical saving.
        try { if (recoveryBinding) { memoryDrafts.delete(recoveryBinding.slot); sessionStorage.removeItem(recoveryBinding.slot); } } catch { /* unavailable */ }
        setNotice("Previous recovery was unavailable, expired or superseded. The saved revision was retained.");
        setCheckpoint("unavailable");
      } finally {
        if (active) setRecoveryReady(true);
      }
    }
    void restore();
    return () => { active = false; };
  }, [recoveryBinding?.slot, recoveryBinding?.key, revision]);

  useEffect(() => {
    if (!recoveryReady) return;
    if (!recoveryBinding) { setCheckpoint("unavailable"); return; }
    let active = true;
    if (!hasWork) {
      memoryDrafts.delete(recoveryBinding.slot);
      try { sessionStorage.removeItem(recoveryBinding.slot); setCheckpoint("none"); }
      catch { setCheckpoint("unavailable"); }
      return;
    }
    const recovery = { revision, entries, editing, mode: representation, profile: presentation, bulk, advanced };
    memoryDrafts.delete(recoveryBinding.slot);
    memoryDrafts.set(recoveryBinding.slot, { key: recoveryBinding.key, expires: Date.now() + 12 * 60 * 60 * 1000, draft: recovery });
    while (memoryDrafts.size > 4) {
      const oldest = memoryDrafts.keys().next().value;
      if (oldest === undefined) break;
      memoryDrafts.delete(oldest);
    }
    setCheckpoint("pending");
    void sealRecovery(recoveryBinding, recovery)
      .then(value => {
        if (!active) return;
        sessionStorage.setItem(recoveryBinding.slot, value);
        setCheckpoint("protected");
      }).catch(() => { if (active) setCheckpoint("memory"); });
    return () => { active = false; };
  }, [recoveryReady, hasWork, recoveryBinding?.slot, recoveryBinding?.key, revision, entries, editing, representation, presentation, bulk, advanced]);

  useEffect(() => {
    if (!hasWork) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasWork]);

  useEffect(() => {
    const pane = reading.current;
    const block = pane?.querySelector(`[data-editorial-index="${selectedIndex}"]`);
    if (!pane || !block || pane.hidden) return;
    const paneTop = pane.getBoundingClientRect().top;
    block.setAttribute("data-editorial-selected", "true");
    pane.scrollTop += block.getBoundingClientRect().top - paneTop - 56;
    return () => block.removeAttribute("data-editorial-selected");
  }, [selectedIndex, surface, inComposition]);

  function confirmNavigation(event: React.MouseEvent<HTMLAnchorElement>) {
    if (hasWork && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey &&
      !window.confirm("Leave this draft? Only the last protected checkpoint can be recovered in this tab.")) event.preventDefault();
  }

  function show(id: number | undefined, next: Entry[] = entries) {
    setEditing(id);
    const ancestors = outlineFor(next).find(entry => entry.id === id)?.ancestors ?? [];
    setCollapsed(current => current.filter(key => !ancestors.includes(key)));
    requestAnimationFrame(() => {
      const heading = editor.current;
      if (!heading) return;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: "auto",
      });
    });
  }

  function insert(items: Block[]) {
    const index = entries.findIndex(entry => String(entry.id) === position);
    const at = index < 0 ? entries.length : index;
    const added = items.map(block => ({ id: nextId.current++, block }));
    const next = [...entries.slice(0, at), ...added, ...entries.slice(at)];
    setEntries(next);
    show(added[0].id, next);
    setError("");
    setNotice(`${added.length} ${added.length === 1 ? "element added" : "elements added"} at position ${at + 1}.`);
  }

  function move(target: number) {
    if (!selected || !entries[target] || target === selectedIndex) return;
    const next = entries.filter(entry => entry.id !== selected.id);
    next.splice(target, 0, selected);
    setEntries(next);
    show(selected.id, next);
    setNotice(`Element moved to position ${target + 1}.`);
  }

  function reviewImport(input: string, format: "TEXT" | "JSON", replaceAll = false) {
    setImportReview(undefined);
    try {
      if (new TextEncoder().encode(input).length > 192 * 1024) throw new Error();
      const parsed = nativeBlocks.parse(format === "JSON" ? JSON.parse(input) : importFormattedText(input, replaceAll));
      if ((replaceAll ? 0 : entries.length) + parsed.length > 200) {
        setError("An edition can contain up to 200 elements.");
        return;
      }
      if (parsed.some(block => block.type === "document") && (!pdf || representation !== "HYBRID")) {
        setError("Supporting PDF elements require a hybrid edition with its own admitted PDF.");
        return;
      }
      setError("");
      setImportReview({ blocks: parsed, format, replaceAll });
    } catch {
      setError(format === "JSON" ? "Use a valid JSON array of editorial elements." : "Check the formatted text and element length limits.");
    }
  }

  return (
    <>
      <form className={canvas.form} data-territory={territory} action={action} onSubmit={event => {
        if (!recoveryReady) { event.preventDefault(); return; }
        const validation = nativeBlocks.safeParse(blocks);
        if (!validation.success || new TextEncoder().encode(serialized).length > 192 * 1024) {
          event.preventDefault();
          const index = validation.success ? undefined : validation.error.issues[0]?.path[0];
          if (typeof index === "number" && entries[index]) show(entries[index].id);
          setError(typeof index === "number" ? `Check element ${index + 1} for missing or oversized fields.` : "Check the number and total size of the elements.");
        }
      }}>
        <header className={canvas.command} data-view={inComposition ? surface : "read"}>
          <div className={canvas.commandRow}>
            <div className={canvas.brand}><strong>I—STUDIO</strong><span>{inComposition ? "Composition" : territory === "review" ? "Preliminary review" : territory === "history" ? "Revision history" : "Formal issuance"}</span></div>
            <nav aria-label="Studio navigation">
              <Link href={registerHref} onClick={confirmNavigation}>Register</Link>
              <Link href={workspaceHref} onClick={confirmNavigation}>Edition workspace</Link>
            </nav>
            <details hidden={!inComposition || !recoveryReady} className={canvas.settings}>
              <summary>Settings</summary>
              <div className={canvas.settingsPanel}>
                <label>Representation
                  <select name="mode" value={representation} onChange={event => {
                    const value = event.target.value as typeof mode;
                    setRepresentation(value);
                    setImportReview(undefined);
                    if (value !== "HYBRID" && insertType === "document") setInsertType("paragraph");
                  }}>
                    <option value="NATIVE" disabled={Boolean(pdf)}>Native</option><option value="HYBRID">Hybrid</option>
                  </select>
                </label>
                <label>Presentation profile
                  <select name="profile" value={presentation} onChange={event => setPresentation(event.target.value as typeof profile)}>
                    <option value="EDITORIAL">Editorial</option><option value="FORMAL">Formal</option><option value="DOCUMENTARY">Documentary</option>
                  </select>
                </label>
              </div>
            </details>
          </div>
          <div className={canvas.commandRow}>
            <div className={canvas.identity}>
              <h1>{edition.title}</h1>
              <p>{edition.origin} · {edition.reference} · Edition {String(edition.edition).padStart(2, "0")} · {inComposition ? "Working draft" : territory === "history" ? "Read-only history" : "Saved composition"}</p>
            </div>
            <div className={canvas.commands}>
              <span role="status" data-dirty={hasWork || undefined}>{!recoveryReady ? "Checking draft recovery…" : hasWork ? "Unsaved changes" : revision ? `Saved · revision ${revision}` : "New draft"}</span>
              <div hidden={!inComposition}><SaveButton disabled={!recoveryReady || !entries.length || (!dirty && !needsDocumentBinding)} /></div>
              {inComposition && hasWork && <span role="status">{checkpoint === "protected" ? "Protected tab checkpoint" : checkpoint === "pending" ? "Protecting checkpoint…" : checkpoint === "memory" ? "Tab-memory only — save before reload" : "Recovery unavailable — save before leaving"}</span>}
              {inComposition && recoveryReady && hasWork && <button type="button" onClick={() => {
                if (!window.confirm("Discard unsaved changes and return to the saved composition?")) return;
                const next = initial.map((block, id) => ({ block, id }));
                setEntries(next); setEditing(next[0]?.id); nextId.current = next.length;
                setCollapsed(headingIds(next)); setPosition("end");
                setRepresentation(mode); setPresentation(profile); setBulk(""); setAdvanced("");
                setImportReview(undefined); setError(""); setNotice("Unsaved changes discarded.");
              }}>Discard unsaved work</button>}
              {savedPreviewHref && <a href={savedPreviewHref} target="_blank" rel="noreferrer">Saved preview ↗</a>}
            </div>
          </div>
          <div className={canvas.modes} role="group" aria-label="Instrument territory">
            <button type="button" aria-pressed={inComposition} onClick={() => setTerritory("composition")}>Composition</button>
            {preliminaryReview && <button type="button" aria-pressed={territory === "review"} onClick={() => setTerritory("review")}>Preliminary review</button>}
            {history && <button type="button" aria-pressed={territory === "history"} onClick={() => setTerritory("history")}>Revision history</button>}
            {savedReview && <button type="button" aria-pressed={territory === "issuance"} onClick={() => setTerritory("issuance")}>Formal issuance</button>}
          </div>
          <div className={canvas.commandRow} hidden={!inComposition}>
            <div className={canvas.modes} role="group" aria-label="Working view">
              {[["split", "Side by side"], ["compose", "Editor"], ["read", "Reading"]].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={surface === value} onClick={() => setSurface(value as typeof surface)}>{label}</button>
              ))}
            </div>
            {surface !== "read" && <button type="button" aria-expanded={outlineOpen} onClick={() => setOutlineOpen(value => !value)}>
              {outlineOpen ? "Hide outline" : "Show outline"}
            </button>}
          </div>
        </header>
        <input type="hidden" name="revision" value={revision} />
        <input type="hidden" name="blocks" value={serialized} />
        <div hidden={!inComposition || !recoveryReady} className={canvas.columns} data-view={surface} data-outline={outlineOpen}>
          <nav hidden={!outlineOpen || surface === "read"} className={canvas.outline} aria-label="Composition outline">
            <h2>Composition outline</h2>
            <div className={canvas.outlineControls}>
              <button type="button" onClick={() => setCollapsed(headingIds(entries))}>Collapse all</button>
              <button type="button" onClick={() => setCollapsed([])}>Expand all</button>
            </div>
            {!entries.length && <p>Insert or import content to begin.</p>}
            <ol>{outline.filter(entry => !entry.ancestors.some(id => collapsed.includes(id))).map(entry => {
              const expandable = outline.some(child => child.ancestors.includes(entry.id));
              const expanded = !collapsed.includes(entry.id);
              return (
                <li key={entry.id} data-depth={entry.ancestors.length} data-heading={entry.block.type === "section" || entry.block.type === "subsection"}>
                  {expandable && <button type="button" aria-label={`${expanded ? "Collapse" : "Expand"} ${labelFor(entry.block)}`}
                    aria-expanded={expanded} onClick={() => setCollapsed(current => expanded ? [...current, entry.id] : current.filter(id => id !== entry.id))}>
                    {expanded ? "−" : "+"}
                  </button>}
                  <button type="button" aria-current={editing === entry.id ? "true" : undefined} onClick={() => show(entry.id)}>
                    {entry.block.type === "section" || entry.block.type === "subsection" ? labelFor(entry.block) : names[entry.block.type] + " · " + labelFor(entry.block)}
                  </button>
                </li>
              );
            })}</ol>
          </nav>
          <div hidden={surface === "read"} className={canvas.editor}>
            <p className={canvas.eyebrow}>{outline[selectedIndex]?.ancestors.map(id => outline.find(entry => entry.id === id))
              .flatMap(entry => entry ? [labelFor(entry.block)] : []).join(" / ") || "Composition"}</p>
            <div className={canvas.elementNav}>
              <button type="button" disabled={selectedIndex <= 0} onClick={() => show(entries[selectedIndex - 1]?.id)}>Previous element</button>
              <span>{selectedIndex >= 0 ? selectedIndex + 1 : 0} / {entries.length}</span>
              <button type="button" disabled={selectedIndex < 0 || selectedIndex >= entries.length - 1} onClick={() => show(entries[selectedIndex + 1]?.id)}>Next element</button>
            </div>
            <h2 ref={editor} tabIndex={-1}>{selected ? names[selected.block.type] : "Edit element"}</h2>
            {selected && (
              <fieldset className={canvas.content} key={selected.id} aria-label={names[selected.block.type]}>
                <BlockFields block={selected.block} update={block => setEntries(current => current.map(entry => entry.id === selected.id ? { ...entry, block } : entry))} />
                <details className={canvas.secondary}>
                  <summary>Reposition or remove</summary>
                  <div className={styles.editorActions}>
                  <button type="button" disabled={selectedIndex === 0} onClick={() => move(selectedIndex - 1)}>Move up</button>
                  <button type="button" disabled={selectedIndex === entries.length - 1} onClick={() => move(selectedIndex + 1)}>Move down</button>
                  <button type="button" onClick={() => {
                    const next = entries.filter(entry => entry.id !== selected.id);
                    setEntries(next);
                    if (position === String(selected.id)) setPosition("end");
                    show(next[Math.min(selectedIndex, next.length - 1)]?.id, next);
                    setNotice("Element removed.");
                  }}>Remove element</button>
                </div>
                <label>Move to position
                  <select value={selectedIndex} onChange={event => move(Number(event.target.value))}>
                    {entries.map((entry, index) => <option key={entry.id} value={index}>{index + 1}</option>)}
                  </select>
                </label>
                </details>
              </fieldset>
            )}
            <details className={canvas.secondary}>
              <summary>Insert or replace composition</summary>
            <label>Insert before
              <select value={position} onChange={event => setPosition(event.target.value)}>
                <option value="end">End of draft</option>
                {entries.map(({ id, block }, index) => <option key={id} value={id}>{index + 1}. {labelFor(block)}</option>)}
              </select>
            </label>
            <label>Element type
              <select value={insertType} onChange={event => setInsertType(event.target.value as Block["type"])}>
                {Object.entries(names).map(([key, name]) => <option key={key} value={key} disabled={key === "document" && (!pdf || representation !== "HYBRID")}>{name}</option>)}
              </select>
            </label>
            <button type="button" disabled={entries.length >= 200} onClick={() => insert([examples[insertType]])}>Insert element</button>
            <details className={styles.editorPanel}>
              <summary>Import formatted text</summary>
              <p>Use # or ## for sections, ### for subsections, - or 1. for lists, and &gt; for declarations. Separate paragraphs with blank lines.</p>
              <label>Formatted text <textarea rows={6} value={bulk} onChange={event => { setBulk(event.target.value); setImportReview(undefined); }} /></label>
              <div className={styles.editorActions}>
                <button type="button" onClick={() => reviewImport(bulk, "TEXT")}>Review formatted insertion</button>
                <button type="button" onClick={() => reviewImport(bulk, "TEXT", true)}>Review formatted replacement</button>
              </div>
              <p>For a document heading in a replacement, begin with # Title followed immediately by Subtitle: text. The instrument reference and edition remain unchanged.</p>
            </details>
            <details className={styles.editorPanel}>
              <summary>Advanced JSON import</summary>
              <label>JSON array of content elements <textarea rows={6} value={advanced} onChange={event => { setAdvanced(event.target.value); setImportReview(undefined); }} /></label>
              <div className={styles.editorActions}>
                <button type="button" onClick={() => reviewImport(advanced, "JSON")}>
                  Review JSON insertion
                </button>
                <button type="button" onClick={() => reviewImport(advanced, "JSON", true)}>
                  Review JSON replacement
                </button>
              </div>
            </details>
            {importReview && (
              <fieldset className={styles.editorPanel}>
                <legend>{importReview.replaceAll
                  ? "Replace composition"
                  : "Confirm import"}</legend>
                {importReview.replaceAll ? (
                  <p role="alert">
                    Replace all {entries.length} current elements with{" "}
                    {importReview.blocks.length} imported elements.
                    The saved revision remains unchanged until you save.
                  </p>
                ) : (
                  <p>{importReview.blocks.length} elements will be inserted {position === "end" ? "at the end of the draft" : `before element ${entries.findIndex(entry => String(entry.id) === position) + 1}`}.</p>
                )}
                <p>{importReview.blocks.slice(0, 3).map(labelFor).join(" · ")}</p>
                <div className={styles.editorActions}>
                  <button type="button" disabled={(importReview.replaceAll ? 0 : entries.length) + importReview.blocks.length > 200} onClick={() => {
                    if (importReview.replaceAll) {
                      const next = importReview.blocks.map(block => ({
                        id: nextId.current++, block
                      }));
                      setEntries(next);
                      setCollapsed(headingIds(next));
                      setPosition("end");
                      show(next[0]?.id, next);
                      setError("");
                      setNotice(`${next.length} elements replaced. Save draft to persist.`);
                    } else {
                      insert(importReview.blocks);
                    }
                    if (importReview.format === "JSON") setAdvanced(""); else setBulk("");
                    setImportReview(undefined);
                  }}>{importReview.replaceAll
                    ? "Confirm replacement"
                    : "Confirm import"}</button>
                  <button type="button" onClick={() => setImportReview(undefined)}>Cancel</button>
                </div>
              </fieldset>
            )}
            </details>
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
          </div>
          <div ref={reading} id="draft-reading-preview" data-reading-scroll data-view={surface} hidden={surface === "compose"} className={canvas.reading}>
            <h2>Draft reading preview</h2>
            {inComposition && blocks.length ? <NativePublication content={{ ...edition, blocks, supportingDocument: representation === "HYBRID" ? pdf?.binding ?? null : null }}
              profile={presentation} pdfHref={pdf?.href} embedded /> : <p>Added content will appear here.</p>}
          </div>
        </div>
      </form>
      {history && territory === "history" && <section className={canvas.territory} aria-label="Revision history">{history}</section>}
      {preliminaryReview && <section hidden={territory !== "review"} className={canvas.territory} aria-label="Preliminary review and reception">
        {preliminaryReview}
      </section>}
      {savedReview && <section hidden={territory !== "issuance"} className={canvas.territory} aria-label="Formal issuance">
        {!dirty ? savedReview : <p>Save the composition before reviewing it for formal issuance.</p>}
      </section>}
    </>
  );
}
