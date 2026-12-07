"use client";

import { KOMAAS_NETWORK_ENTRIES, type KomaasNetworkEntry } from "./KomaasNetworkStage";
import styles from "./komaas-home.module.css";
import composition from "../komaas/relationship-workspace.module.css";
import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";

export function KomaasHomeStage({
  onSelect, entries = KOMAAS_NETWORK_ENTRIES, admittedCount = 0, awareness = [],
}: { onSelect: (id: string) => void; entries?: readonly KomaasNetworkEntry[]; admittedCount?: number; awareness?: readonly {label: string; ids: readonly string[]}[] }) {
  const navigate = useChamberNavigation();

  function open(id: string, place: string) {
    onSelect(id);
    navigate?.(place);
  }
  const companies = entries.filter((entry) => entry.kind === "ASSET_GROUP");
  const introductions = entries.filter((entry) => entry.kind === "ROYAL_INTRODUCTION");
  const proposedCarats = KOMAAS_NETWORK_ENTRIES.reduce((sum, entry) => sum + (entry.proposedCarats ?? 0), 0);

  return <div className={styles.root}>
    <header className={composition.toolbar} aria-label="Komaas coordination overview">
      <h2>Coordination Home</h2>
      <div className={composition.meta} aria-label="Continuing network totals">
        <span>{companies.length} commercial relationships · {admittedCount} admitted for coordination</span>
        <span>{introductions.length} planned and recorded Royal introductions</span>
      </div>
    </header>
    {!!awareness.length && <section className={composition.actions} aria-label="Relationship movement">
      {awareness.map(item => <button type="button" key={item.label} disabled={!item.ids.length}
        onClick={() => open(item.ids[0], "matters")}>{item.label} · {item.ids.length}</button>)}
    </section>}
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="kk-current-title">
        <p className={styles.eyebrow}>CURRENT WORK</p><h3 id="kk-current-title">In focus</h3>
        <div className={styles.activity}><span>DIAMOND QUALIFICATION</span><h4>Five supplier leads</h4><p>Initial proposal: {proposedCarats.toLocaleString("en-US")} carats across five named organizations. Corporate, custody and inventory evidence pending.</p><small>Next · Confirm authorized contacts and prepare separate LOE intake invitations</small>
          <p><button type="button" onClick={() => { if (companies[0]) open(companies[0].id, "matters"); }}>Open diamond matters →</button></p>
        </div>
        <div className={styles.activity}><span>ROYAL COORDINATION</span><h4>Five-Queen introductions</h4><p>Group introduction proposed; five identities, institutional details and consent remain pending.</p><small>Next · Obtain participant details before scheduling</small>
          <p><button type="button" onClick={() => open("royal-01", "matters")}>View royal introductions →</button></p>
        </div>
      </section>
      <section className={styles.panel} aria-labelledby="kk-next-title">
        <p className={styles.eyebrow}>NEXT PASSAGE</p><h3 id="kk-next-title">To advance</h3>
        <div className={styles.step}><b>01</b><div><span>IDENTITY</span><p>Confirm each supplier's legal identity, jurisdiction and authorized recipient.</p></div></div>
        <div className={styles.step}><b>02</b><div><span>DOCUMENTARY SCOPE</span><p>Specify diamonds (rough/polished, natural/lab-grown), parcel evidence, SKR verification and ownership review.</p></div></div>
        <div className={styles.step}><b>03</b><div><span>INTRODUCTION</span><p>Request the Queens' details and propose a meeting only after participants are confirmed.</p></div></div>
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
          <p>{entry.coordinationAction}</p>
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
