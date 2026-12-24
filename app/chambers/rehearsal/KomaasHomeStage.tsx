"use client";

import { KOMAAS_NETWORK_ENTRIES, type KomaasNetworkEntry } from "./KomaasNetworkStage";
import { useState } from "react";
import styles from "./komaas-home.module.css";
import composition from "../komaas/relationship-workspace.module.css";
import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";

export function KomaasHomeStage({
  onSelect, entries = KOMAAS_NETWORK_ENTRIES, admittedCount = 0, awareness = [], welcomeDismissed = false, dismissWelcome, preview = false, participantName,
}: { onSelect: (id: string) => void; entries?: readonly KomaasNetworkEntry[]; admittedCount?: number; welcomeDismissed?: boolean; dismissWelcome?: () => void; preview?: boolean; participantName?: string; awareness?: readonly {label: string; ids: readonly string[]}[] }) {
  const navigate = useChamberNavigation();
  const [stage,setStage] = useState(0);
  const stages = [["Introduction","Introduce the institution","Provide its name, representative’s full name and email through the established coordination channel."],["Reception","Private reception","Institutional administration prepares a private invitation."],["Alignment","Encounter our foundations","The representative reads the Eco-Nommo Manifesto and acknowledges its nine principles."],["Expression","Present resources and intentions","The Letter of Expression presents minerals, supply capacity, documentation and intentions for institutional review."],["Relationship","Develop commercial readiness","Continuing correspondence, documentary review and commercial alignment proceed within applicable authority."],["Trade","Advance toward responsible trade","Qualified and authorized undertakings may proceed through the institution’s Commercial Chamber."]];

  function open(id: string, place: string) {
    onSelect(id);
    navigate?.(place);
  }
  const companies = entries.filter((entry) => entry.kind === "ASSET_GROUP");

  return <div className={styles.root}>
    <section className={styles.welcome} aria-label="Chamber welcome">
      <h2>{participantName ? `Welcome, ${participantName}.` : "Welcome to the Chamber."}</h2>
      {welcomeDismissed ? <p>An institutional home for our shared work. <a href="https://axpt.io">Powered by axpt.io.</a></p> : <>
        <p><strong>Trade. Restoration. Cultural preservation. Building bridges.</strong></p>
        <a href="https://axpt.io">Powered by axpt.io.</a>
        {dismissWelcome && <button type="button" aria-label="Dismiss welcome" title="Dismiss welcome" onClick={dismissWelcome}>×</button>}
      </>}
    </section>
    <section className={styles.homeLinks} aria-label="Continuing coordination">
      <div><h3>Your network</h3><p>Institutions and continuing relationships.</p><button type="button" onClick={()=>navigate?.("network")}>Open Network</button></div>
      <div><h3>Institutional matters</h3><p>Correspondence and coordination.</p><button type="button" onClick={()=>navigate?.("matters")}>Open Matters</button></div>
    </section>
    <section id="institutional-passage" className={styles.passageHome} aria-label="Guiding your network">
      <p className={styles.eyebrow}>GUIDING YOUR NETWORK</p><h3>The institutional passage</h3>
      <div className={styles.stageRail}>{stages.map(([label],i)=><button key={label} type="button" aria-pressed={stage===i} onClick={()=>setStage(i)}><span>{String(i+1).padStart(2,"0")}</span>{label}</button>)}</div>
      <div className={styles.stageDetail} aria-live="polite"><strong>{String(stage+1).padStart(2,"0")} · {stages[stage][1]}</strong><p>{stages[stage][2]}</p></div>
      <p className={styles.orientationNote}>Each opportunity develops according to readiness, alignment and agreed arrangements. This is guidance, not a record of commercial progress or authority.</p>
    </section>
    <header className={composition.toolbar} aria-label="Komaas coordination overview">
      <h2>Commercial activity</h2>
      <div className={composition.meta} aria-label="Continuing network totals">
        <span>{preview ? "Administrative preview · Example relationships" : `${companies.length} active institutional matters · ${admittedCount} admitted for coordination`}</span>
      </div>
    </header>
    {!!awareness.length && <section className={composition.actions} aria-label="Relationship movement">
      {awareness.map(item => <button type="button" key={item.label} disabled={!item.ids.length}
        onClick={() => open(item.ids[0], "matters")}>{item.label} · {item.ids.length}</button>)}
    </section>}
    <section className={styles.loe} aria-labelledby="kk-loe-title">
      <div className={styles.loeHead}><div><p className={styles.eyebrow}>CURRENT ACTIVITY</p><h3 id="kk-loe-title">Institutional matters</h3></div><span>Authorized coordination</span></div>
      <p className={styles.loeNote}>The register shows recorded LOE standing. Issuance requires French-Ward authority.</p>
      {!companies.length && <p>No active institutional matters yet. Recorded work will appear here as it progresses.</p>}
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
  </div>;
}
