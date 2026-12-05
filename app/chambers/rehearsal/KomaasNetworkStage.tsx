"use client";

import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";
import styles from "./komaas-network.module.css";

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
  name: `Royal introduction ${String(index + 1).padStart(2, "0")}`,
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
export function KomaasNetworkStage({ selectedId, onSelect, entries = KOMAAS_NETWORK_ENTRIES }: Readonly<{ entries?: readonly KomaasNetworkEntry[]; selectedId: string; onSelect: (id: string) => void }>) {
  const navigate = useChamberNavigation();
  const group: Group =
    entries.find(entry => entry.id === selectedId)?.kind
    ?? "ASSET_GROUP";
  const members = entries.filter((entry) => entry.kind === group);
  return <div className={styles.root}>
    <section className={styles.intro} aria-label="Komaas relationship directory orientation">
      <p className={styles.eyebrow}>KOMAAS · NETWORK DIRECTORY</p>
      <h2>Relationships in motion</h2>
      <p>Documented introductions, qualification gaps and next actions. No live institutional directory, asset verification or commercial execution is represented here.</p>
      <div className={styles.summary} aria-label="Proposed coordination scope">
        <div><span>Asset group leads</span><strong>{entries.filter(entry => entry.kind === "ASSET_GROUP").length}</strong><small>Commercial coordination</small></div>
        <div><span>Royal introductions</span><strong>{entries.filter(entry => entry.kind === "ROYAL_INTRODUCTION").length}</strong><small>Introduction preparations</small></div>
        <div><span>Proposed aggregate</span><strong>5,000 <em>ct</em></strong><small>Diamonds · unverified</small></div>
      </div>
    </section>
    <section aria-label="Network relationship list" className={styles.directory}>
      <div className={styles.directoryHeading}>
        <div><p className={styles.eyebrow}>RELATIONSHIP FIELD</p><h3>Introductions & next actions</h3></div>
        <span className={styles.rehearsalTag}>PROPOSED RELATIONSHIPS</span>
      </div>
      <div className={styles.tabs} role="group" aria-label="Relationship group">
        <button type="button" aria-pressed={group === "ASSET_GROUP"} onClick={() => { onSelect("asset-01"); }}>Asset groups</button>
        <button type="button" aria-pressed={group === "ROYAL_INTRODUCTION"} onClick={() => { onSelect("royal-01"); }}>Royal introductions</button>
      </div>
      <div className={styles.cards}>
        {members.map((entry, index) => <button type="button" key={entry.id} className={styles.entry} data-selected={selectedId === entry.id} aria-pressed={selectedId === entry.id} onClick={() => onSelect(entry.id)}>
          <span className={styles.entryNumber}>{String(index + 1).padStart(2, "0")}</span>
          <span className={styles.entryBody}>
            <strong>{entry.name}</strong>
            <span className={styles.territory}>{entry.territory}</span>
            <span className={styles.next}><b>Next action</b> {entry.coordinationAction}</span>
          </span>
          <span className={styles.entryEnd}>
            <span className={styles.posture}>{entry.kind === "ASSET_GROUP" ? "Identified lead" : "Planned introduction"}</span>
            <span className={styles.qualifier}>Qualification pending</span>
            {entry.kind === "ASSET_GROUP" ? <span className={styles.loeState}>FW LOE · Status unavailable</span> : null}
            {entry.proposedCarats !== null ? <span className={styles.qty}>{entry.proposedCarats.toLocaleString("en-US")} ct proposed</span> : null}
            <span className={styles.selectHint}>{selectedId === entry.id ? "Selected · inspect details →" : "Select for details →"}</span>
          </span>
        </button>)}
      </div>
      <button type="button"
        disabled={!navigate}
        onClick={() => navigate?.("matters")}>
        Open selected relationship in Matters →
      </button>
      <p className={styles.guidance}>Select a relationship, then use <strong>Inspect details</strong> in the fixed section bar to review the source and qualification boundary. Selection does not update or authorize any record.</p>
    </section>
  </div>;
}

export function KomaasNetworkInspector({ entry }: Readonly<{ entry: KomaasNetworkEntry }>) {
  return <section className={styles.inspector} aria-label="Selected Komaas relationship">
    <p className={styles.eyebrow}>SELECTED RELATIONSHIP</p>
    <h3>{entry.name}</h3>
    <dl>
      <div><dt>Source posture</dt><dd>{entry.sourcePosture}</dd></div>
      <div><dt>Qualification</dt><dd>{entry.qualification}</dd></div>
      <div><dt>Next action</dt><dd>{entry.coordinationAction}</dd></div>
      {entry.product ? <div><dt>Proposed product</dt><dd>Diamonds · {entry.proposedCarats?.toLocaleString("en-US")} carats, not verified</dd></div> : null}
      <div><dt>FW LOE</dt><dd>{entry.loeStatus === "NOT_ISSUED" ? "Live status unavailable · French-Ward authority required" : "Not applicable to royal introduction"}</dd></div>
      <div><dt>Documentary posture</dt><dd>{entry.evidence}</dd></div>
    </dl>
    <p className={styles.boundary}>Directory presence is not legal identity confirmation, Chamber admission, supply acceptance, ownership evidence or permission to transact.</p>
  </section>;
}
