"use client";

import { KOMAAS_NETWORK_ENTRIES, type KomaasNetworkEntry } from "./KomaasNetworkStage";
import { useState } from "react";
import styles from "./komaas-home.module.css";
import composition from "../komaas/relationship-workspace.module.css";
import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";

export function KomaasHomeStage({
  onSelect, entries = KOMAAS_NETWORK_ENTRIES, admittedCount = 0, awareness = [], welcomeDismissed = false, dismissWelcome, preview = false, participantName, personalReception = false,
}: { onSelect: (id: string) => void; entries?: readonly KomaasNetworkEntry[]; admittedCount?: number; welcomeDismissed?: boolean; dismissWelcome?: () => void; preview?: boolean; participantName?: string; personalReception?: boolean; awareness?: readonly {label: string; ids: readonly string[]}[] }) {
  const navigate = useChamberNavigation();
  const [stage,setStage] = useState(0);
  const stages = [["Introduction","Introduce an institution","Select New Introduction within your Network. Provide the institution and representative particulars. French-Ward will coordinate the next steps."],["Reception","Private institutional reception","French-Ward reviews your introduction and coordinates the private invitation. The representative encounters our foundational principles and presents their institution’s resources."],["Participation","Independent commercial participation","Each institution may advance toward qualified and authorized trade through its own Commercial Chamber. Your Komaas Chamber remains the foundation of our partnership and the coordination of your network."]];

  const displayedStages = personalReception ? [
    ["Introduction", "Introduce an institution", "Institutional introductions are coordinated separately by authorized participants. Your personal Chamber does not establish nomination authority."],
    ["Reception", "Private institutional reception", "French-Ward coordinates private invitations under separately established authority. Representatives encounter the foundational principles and present their institution’s resources."],
    ["Participation", "Independent commercial participation", "Each institution may advance through its own authorized Commercial Chamber. Personal foundational participation does not establish commercial or transactional authority."],
  ] : stages;

  function open(id: string, place: string) {
    onSelect(id);
    navigate?.(place);
  }
  const companies = entries.filter((entry) => entry.kind === "ASSET_GROUP");

  return <div className={styles.root}>
    <section className={styles.welcome} aria-label="Chamber welcome">
      <h2>{participantName ? `Welcome, ${participantName}.` : "Welcome to the Chamber."}</h2>
      {personalReception && <p role="status">Foundational participation acknowledged.</p>}
      {welcomeDismissed ? <p>An institutional home for our shared work. <a href="https://axpt.io">Powered by axpt.io.</a></p> : <>
        <p><strong>Trade. Restoration. Cultural preservation. Building bridges.</strong></p>
        <a href="https://axpt.io">Powered by axpt.io.</a>
        {dismissWelcome && <button type="button" aria-label="Dismiss welcome" title="Dismiss welcome" onClick={dismissWelcome}>×</button>}
      </>}
    </section>
    <section className={styles.homeLinks} aria-label="Continuing coordination">
      <div><h3>Your Network</h3><p>Institutions and continuing relationships.</p><button type="button" onClick={()=>navigate?.("network")}>View your network</button></div>
      <div><h3>Institutional Matters</h3><p>Correspondence and coordination.</p><button type="button" onClick={()=>navigate?.("matters")}>View institutional matters</button></div>
    </section>
    <section id="institutional-passage" className={styles.passageHome} aria-label="Guiding your network">
      <p className={styles.eyebrow}>CHAMBER GUIDANCE</p><h3>Growing your network</h3>
      <div className={styles.stageRail} style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))"}}>{displayedStages.map(([label],i)=><button key={label} type="button" aria-pressed={stage===i} onClick={()=>setStage(i)}><span>{String(i+1).padStart(2,"0")}</span>{label}</button>)}</div>
      <div className={styles.stageDetail} aria-live="polite"><strong>{displayedStages[stage][1]}</strong><p>{displayedStages[stage][2].split(/(New Introduction|Network)/g).map((part,i)=>/^(New Introduction|Network)$/.test(part)?<strong key={i}>{part}</strong>:part)}</p>{stage===0 && <button className={composition.secondary} type="button" onClick={()=>navigate?.("network")}>Open Network →</button>}<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:"1rem",marginTop:"1rem"}}><button className={composition.secondary} type="button" disabled={stage===0} onClick={()=>setStage(stage-1)}>Previous</button><small>{stage+1} of 3</small><button className={composition.secondary} type="button" disabled={stage===2} onClick={()=>setStage(stage+1)}>Next →</button></div></div>
    </section>
    <header className={composition.toolbar} aria-label="Komaas coordination overview">
      <h2>Commercial Activity</h2>
      <div className={composition.meta} aria-label="Continuing network totals">
        <span>{personalReception ? "Personal reception · no commercial authority" : preview ? "Administrative preview · Example relationships" : `${companies.length} active institutional matters · ${admittedCount} admitted for coordination`}</span>
      </div>
    </header>
    {!!awareness.length && <section className={composition.actions} aria-label="Relationship movement">
      {awareness.map(item => <button type="button" key={item.label} disabled={!item.ids.length}
        onClick={() => open(item.ids[0], "matters")}>{item.label} · {item.ids.length}</button>)}
    </section>}
    <section className={styles.loe} aria-labelledby="kk-loe-title">
      <div className={styles.loeHead}><div><p className={styles.eyebrow}>CURRENT ACTIVITY</p><h3 id="kk-loe-title">Institutional matters</h3></div><span>Authorized coordination</span></div>
      <p className={styles.loeNote}>{personalReception ? "Institutional correspondence and commercial records require separately established access." : "The register shows recorded LOE standing. Issuance requires French-Ward authority."}</p>
      {!companies.length && <p>{personalReception ? "No institutional matters are projected into this personal reception." : "No active institutional matters yet. Recorded work will appear here as it progresses."}</p>}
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
