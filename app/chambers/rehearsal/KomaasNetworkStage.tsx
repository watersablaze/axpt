"use client";

import type { ReactNode } from "react";

import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";
import styles from "./komaas-network.module.css";
import composition from "../komaas/relationship-workspace.module.css";
import { RelationshipDialog } from "../komaas/RelationshipDialog";

/** Presentation fixtures from King Komana’s coordination message, NOT verified entities or inventory. */
export type KomaasNetworkEntry = Readonly<{
  id: string;
  kind: "ASSET_GROUP" | "ROYAL_INTRODUCTION";
  name: string;
  territory: string;
  sourcePosture: string;
  qualification: string;
  coordinationAction: string;
  proposedCarats: number | null;
  product: "DIAMONDS" | null;
  loeStatus: "NOT_ISSUED" | "NOT_APPLICABLE";
  evidence: string;
  currentLoeLabel?: string;
  title?: string;
  actionHeading?: "Your next action" | "Awaiting another participant" | "Recorded milestone" | "Administrative preview";
  recordParticulars?: boolean;
}>;

const companies: readonly KomaasNetworkEntry[] = [
  { id: "asset-01", kind: "ASSET_GROUP", name: "Lifestyle Mining Pty Ltd", territory: "South Africa", sourcePosture: "Named by King Komana", qualification: "Legal identity and inventory not verified", coordinationAction: "Confirm authorized contact; prepare company-specific LOE intake invitation", proposedCarats: 1000, product: "DIAMONDS", loeStatus: "NOT_ISSUED", evidence: "Introduction communication only; SKR and photographs not received" },
  { id: "asset-02", kind: "ASSET_GROUP", name: "Komaas Group of Companies Pty Ltd", territory: "South Africa", sourcePosture: "Named by King Komana", qualification: "Legal identity, asset role and inventory not verified", coordinationAction: "Confirm supplier role and authorized contact; prepare LOE", proposedCarats: 1000, product: "DIAMONDS", loeStatus: "NOT_ISSUED", evidence: "Introduction communication only; SKR and photographs not received" },
  { id: "asset-03", kind: "ASSET_GROUP", name: "Amsi Africa Investment Pty Ltd", territory: "South Africa · Refinery described", sourcePosture: "Named by King Komana", qualification: "Refinery capacity, supply role and inventory not verified", coordinationAction: "Clarify refinery versus supplier capacity; prepare scoped LOE intake", proposedCarats: 1000, product: "DIAMONDS", loeStatus: "NOT_ISSUED", evidence: "Introduction communication only; no refinery or stock verification" },
  { id: "asset-04", kind: "ASSET_GROUP", name: "Komaas Africa Development Private Limited", territory: "Zimbabwe", sourcePosture: "Named by King Komana", qualification: "Legal identity and inventory not verified", coordinationAction: "Confirm authorized contact; prepare company-specific LOE intake invitation", proposedCarats: 1000, product: "DIAMONDS", loeStatus: "NOT_ISSUED", evidence: "Introduction communication only; SKR and photographs not received" },
  { id: "asset-05", kind: "ASSET_GROUP", name: "Bujumbura Mining Investment Limited", territory: "Jurisdiction to confirm", sourcePosture: "Named by King Komana", qualification: "Jurisdiction, legal identity and inventory not verified", coordinationAction: "Confirm jurisdiction and authorized contact before LOE", proposedCarats: 1000, product: "DIAMONDS", loeStatus: "NOT_ISSUED", evidence: "Introduction communication only; jurisdiction, SKR and photographs not verified" },
];
const royal: readonly KomaasNetworkEntry[] = Array.from({ length: 5 }, (_, index) => ({
  id: `royal-0${index + 1}`,
  kind: "ROYAL_INTRODUCTION" as const,
  name: `Prepared place ${String(index + 1).padStart(2, "0")}`,
  territory: "Institution and jurisdiction pending",
  sourcePosture: "Five-Queen meeting proposed by King Komana",
  qualification: "Individual identity and representative capacity pending",
  coordinationAction: "Obtain identity, consent and institution details; then coordinate introduction",
  proposedCarats: null,
  product: null,
  loeStatus: "NOT_APPLICABLE" as const,
  evidence: "Group introduction proposal only; no individual institution admitted",
}));
export const KOMAAS_NETWORK_ENTRIES: readonly KomaasNetworkEntry[] = [...companies, ...royal];

type Group = "ASSET_GROUP" | "ROYAL_INTRODUCTION";
export function KomaasNetworkStage({ selectedId, onSelect, creation, entries = KOMAAS_NETWORK_ENTRIES, referenceEntries = [] }: Readonly<{ entries?: readonly KomaasNetworkEntry[]; referenceEntries?: readonly KomaasNetworkEntry[]; selectedId: string; onSelect: (id: string) => void; creation?: (openMatter: (id: string) => void) => ReactNode }>) {
  const navigate = useChamberNavigation();
  const group: Group =
    entries.find(entry => entry.id === selectedId)?.kind
    ?? "ASSET_GROUP";
  const members = entries.filter((entry) => entry.kind === group);
  function openMatter(id: string) {
    onSelect(id);
    navigate?.("matters");
  }
  function selectGroup(kind: Group) {
    const first = entries.find(entry => entry.kind === kind);
    if (first) onSelect(first.id);
  }
  return <div className={styles.root}>
    <header className={composition.toolbar}>
      <div><h2>Relationship register</h2>
        <div className={composition.meta}>
          <span>{entries.filter(entry => entry.kind === "ASSET_GROUP").length} commercial</span>
          <span>{entries.filter(entry => entry.kind === "ROYAL_INTRODUCTION").length} Institutional introductions</span>
        </div>
      </div>
      {creation && <div className={composition.actions} aria-label="Create relationship">{creation(openMatter)}</div>}
    </header>
    <section className={styles.directory} aria-label="Network relationships">
      <div className={styles.tabs} role="group" aria-label="Relationship group">
        <button type="button" aria-pressed={group === "ASSET_GROUP"} onClick={() => selectGroup("ASSET_GROUP")}>Commercial institutions</button>
        <button type="button" aria-pressed={group === "ROYAL_INTRODUCTION"} onClick={() => selectGroup("ROYAL_INTRODUCTION")}>Institutional introductions</button>
      </div>
      {group === "ROYAL_INTRODUCTION" && <section className={composition.recordBlock} aria-label="The Five Queens">
        <h3>The Five Queens</h3>
        <p>Five places have been prepared in recognition of the Queens you wish to introduce. Kindly record each individual's genuine particulars, represented institution and participation standing within her respective record.</p>
      </section>}
      {!members.length && <p className={composition.recordBlock}>No recorded relationships in this view. Use the creation controls when available.</p>}
      <div className={composition.cards}>
        {members.map(entry => <article className={composition.card} key={entry.id} data-selected={selectedId === entry.id}>
          <div>
            <h3>{entry.name}</h3>
            {entry.title && <p>{entry.title}</p>}
            <p className={composition.standing}>{entry.qualification}</p>
            {entry.territory && <p>{entry.territory}</p>}
            {entry.currentLoeLabel && <p>LOE · {entry.currentLoeLabel}</p>}
            <p><strong>{entry.actionHeading ?? "Recorded milestone"}</strong> · {entry.coordinationAction}</p>
          </div>
          <div className={composition.actions}>
            <RelationshipDialog title="Inspect details">
              {() => <KomaasNetworkInspector entry={entry} />}
            </RelationshipDialog>
            <button type="button" className={composition.primary} disabled={!navigate}
              onClick={() => openMatter(entry.id)}>{entry.recordParticulars ? "Record particulars" : "Open in Matters"}</button>
          </div>
        </article>)}
      </div>
    </section>
    {!!referenceEntries.length && <details className={composition.recordBlock}>
      <summary>Reference register · {referenceEntries.length} preliminary records</summary>
      <ul>{referenceEntries.map(item => <li key={item.id}>
        <button type="button" onClick={() => openMatter(item.id)}>{item.name}{item.recordParticulars ? " · Record particulars" : ""}</button>
      </li>)}</ul>
    </details>}
  </div>;
}

export function KomaasNetworkInspector({ entry }: Readonly<{ entry: KomaasNetworkEntry }>) {
  return <section className={styles.inspector} aria-label="Selected Komaas relationship">
    <p className={styles.eyebrow}>SELECTED RELATIONSHIP</p>
    <h3>{entry.name}</h3>
            {entry.title && <p>{entry.title}</p>}
    <dl>
      <div><dt>Source posture</dt><dd>{entry.sourcePosture}</dd></div>
      <div><dt>Qualification</dt><dd>{entry.qualification}</dd></div>
      <div><dt>{entry.actionHeading ?? "Recorded milestone"}</dt><dd>{entry.coordinationAction}</dd></div>
      {entry.product ? <div><dt>Proposed product</dt><dd>Diamonds · {entry.proposedCarats?.toLocaleString("en-US")} carats, not verified</dd></div> : null}
      <div><dt>FW LOE</dt><dd>{entry.loeStatus === "NOT_ISSUED" ? (entry.currentLoeLabel ?? "No authorized LOE standing available") : "Not applicable to royal introduction"}</dd></div>
      <div><dt>Documentary posture</dt><dd>{entry.evidence}</dd></div>
    </dl>
    <p className={styles.boundary}>Directory presence is not legal identity confirmation, Chamber admission, supply acceptance, ownership evidence or permission to transact.</p>
  </section>;
}
