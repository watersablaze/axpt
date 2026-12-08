"use client";

import { KOMAAS_NETWORK_ENTRIES, type KomaasNetworkEntry } from "./KomaasNetworkStage";
import styles from "./komaas-home.module.css";
import composition from "../komaas/relationship-workspace.module.css";
import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";

export function KomaasHomeStage({
  onSelect, entries = KOMAAS_NETWORK_ENTRIES, admittedCount = 0, awareness = [], welcomeDismissed = false, dismissWelcome, preview = false,
}: { onSelect: (id: string) => void; entries?: readonly KomaasNetworkEntry[]; admittedCount?: number; welcomeDismissed?: boolean; dismissWelcome?: () => void; preview?: boolean; awareness?: readonly {label: string; ids: readonly string[]}[] }) {
  const navigate = useChamberNavigation();

  function open(id: string, place: string) {
    onSelect(id);
    navigate?.(place);
  }
  const companies = entries.filter((entry) => entry.kind === "ASSET_GROUP");
  const introductions = entries.filter((entry) => entry.kind === "ROYAL_INTRODUCTION");
  const proposedCarats = KOMAAS_NETWORK_ENTRIES.reduce((sum, entry) => sum + (entry.proposedCarats ?? 0), 0);

  return <div className={styles.root}>
    <section className={styles.welcome} aria-label="Chamber welcome">
      <h2>Welcome to the Chamber.</h2>
      {welcomeDismissed ? <p>An institutional home for our shared work. <a href="https://axpt.io">Powered by axpt.io.</a></p> : <>
        <p>This is our digital home for genuine, real-world work.</p>
        <p>Here, we gather, coordinate and bring our shared intentions into being:</p>
        <p><strong>Trade. Restoration. Cultural preservation. Building bridges.</strong></p>
        <a href="https://axpt.io">Powered by axpt.io.</a>
        {dismissWelcome && <button type="button" onClick={dismissWelcome}>Dismiss welcome</button>}
      </>}
    </section>
    <header className={composition.toolbar} aria-label="Komaas coordination overview">
      <h2>Coordination Home</h2>
      <div className={composition.meta} aria-label="Continuing network totals">
        <span>{preview ? "Administrative preview · Example relationships" : `${companies.length} commercial relationships · ${admittedCount} admitted for coordination`}</span>
        <span>{introductions.length} planned and recorded Institutional introductions</span>
      </div>
    </header>
    {!!awareness.length && <section className={composition.actions} aria-label="Relationship movement">
      {awareness.map(item => <button type="button" key={item.label} disabled={!item.ids.length}
        onClick={() => open(item.ids[0], "matters")}>{item.label} · {item.ids.length}</button>)}
    </section>}
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="kk-current-title">
        <p className={styles.eyebrow}>CURRENT WORK</p><h3 id="kk-current-title">In focus</h3>
        <div className={styles.activity}><span>DIAMOND QUALIFICATION</span><h4>Five supplier leads</h4><p>Initial proposal: {proposedCarats.toLocaleString("en-US")} carats across five named organizations. Corporate, custody and inventory evidence pending.</p>
          <p><button type="button" onClick={() => { if (companies[0]) open(companies[0].id, "matters"); }}>Open diamond matters →</button></p>
        </div>
        <div className={styles.activity}><span>ROYAL COORDINATION</span><h4>Five-Queen introductions</h4><p>Five prepared places for the foundational initiative. Open the register to see which particulars have been recorded.</p>
          <p><button type="button" onClick={() => open("royal-01", "network")}>Open Institutional Introductions →</button></p>
        </div>
      </section>
    </div>
    <section className={styles.loe} aria-labelledby="kk-loe-title">
      <div className={styles.loeHead}><div><p className={styles.eyebrow}>FRENCH-WARD · PROPOSED LOE WORK</p><h3 id="kk-loe-title">Company-specific LOE intakes</h3></div><span>Authorized coordination</span></div>
      <p className={styles.loeNote}>The register shows recorded LOE standing. Issuance requires French-Ward authority.</p>
      <div className={styles.loeGrid}>
        {companies.map((entry, i) => <article key={entry.id} className={styles.loeItem}>
          <span className={styles.ordinal}>{String(i+1).padStart(2,"0")}</span>
          <strong>{entry.name}</strong><small>{entry.proposedCarats !== null ? "Diamonds · " + entry.proposedCarats.toLocaleString("en-US") + " ct proposed" : "Continuing commercial coordination"}</small>
          <span className={styles.loeState}>{entry.currentLoeLabel ?? "No authorized LOE standing available"}</span>
          <p><strong>{entry.actionHeading ?? "Recorded milestone"}</strong> · {entry.coordinationAction}</p>
           <button type="button"
             onClick={() => open(entry.id, "matters")}>
             Open LOE coordination →
           </button>
        </article>)}
      </div>
    </section>
    <section className={styles.record} aria-label="Continuing record"><div><p className={styles.eyebrow}>CONTINUING RECORD</p><h3>Evidence and continuity</h3></div><p>Source: King Komana’s coordination communication. Documentary confirmation is pending for stock, SKR and corporate evidence. Each relationship proceeds under its own institutional authority.</p></section>
  </div>;
}
