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
  const stages = [["Introduction","Introduce an institution","Open Network and select New Commercial Introduction. Record the institution’s name, jurisdiction and commercial context. Include the representative’s name and capacity where available. Select Save for French-Ward review.","King Komana · Komaas"],["Admission","Admission for coordination","French-Ward examines the introduction. Admission is established through the applicable registration authority. When the record shows Ready for nomination, you may nominate the representative.","French-Ward · Registration authority"],["Nomination","Nominate the representative","Open Network, select the admitted institution and open its record in Matters to nominate its representative. French-Ward examines the nomination and issues the applicable official private invitation.","King Komana · French-Ward"],["Reception","Institutional reception","The invited representative enters private reception, acknowledges the nine Eco-Nommo principles and submits the Letter of Expression.","Institutional representative"],["Relationship","Develop the institutional relationship","Each institution develops its own relationship, correspondence and commercial opportunities with the support of the network.","Komaas · French-Ward · Institution"],["Trade","Advance toward trade","Your Chamber supports your foundational partnership with French-Ward and coordination of your network. Each institution develops its own commercial relationships and may conduct qualified and authorized trade through its own Commercial Chamber.","Individual institutions · Authorized commercial participants"]];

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
      <div><h3>Your Network</h3><p>Institutions and continuing relationships.</p><button type="button" onClick={()=>navigate?.("network")}>View your network</button></div>
      <div><h3>Institutional Matters</h3><p>Correspondence and coordination.</p><button type="button" onClick={()=>navigate?.("matters")}>View institutional matters</button></div>
    </section>
    <section id="institutional-passage" className={styles.passageHome} aria-label="Guiding your network">
      <p className={styles.eyebrow}>GUIDING YOUR NETWORK</p><h3>From institutional introduction to trade</h3>
      <p>Follow the six stages below to understand how institutions within your network are received and how their mineral resources advance toward trade.</p>
      <p><strong>Select each numbered stage</strong> to review the process and the responsibilities involved.</p>
      <div className={styles.stageRail}>{stages.map(([label],i)=><button key={label} type="button" aria-pressed={stage===i} onClick={()=>setStage(i)}><span>{String(i+1).padStart(2,"0")}</span>{label}</button>)}</div>
      <div className={styles.stageDetail} aria-live="polite"><strong>{String(stage+1).padStart(2,"0")} · {stages[stage][1]}</strong><p>{stages[stage][2].split(/(New Commercial Introduction|Ready for nomination|Letter of Expression|Matters|Network|Save)/g).map((part,i)=>/^(New Commercial Introduction|Ready for nomination|Letter of Expression|Matters|Network|Save)$/.test(part)?<strong key={i}>{part}</strong>:part)}</p>{(stage===0 || stage===1 || stage===2) && <p><button style={{background:"transparent",border:0,borderBottom:"1px solid #899582",color:"#525b49",padding:".4rem",cursor:"pointer"}} type="button" onClick={()=>navigate?.("network")}>{"Open Network →"}</button></p>}<p><small>RESPONSIBILITY</small><br/>{stages[stage][3]}</p><div style={{display:"flex",justifyContent:"space-between",gap:"1rem"}}><button style={{background:"transparent",border:0,borderBottom:"1px solid #899582",color:"#525b49",padding:".4rem",cursor:"pointer"}} type="button" disabled={stage===0} onClick={()=>setStage(stage-1)}>Previous stage</button><button style={{background:"transparent",border:0,borderBottom:"1px solid #899582",color:"#525b49",padding:".4rem",cursor:"pointer"}} type="button" disabled={stage===5} onClick={()=>setStage(stage+1)}>Next stage →</button></div></div>
      <p className={styles.orientationNote}>Each commercial opportunity develops according to the readiness of the resources, the alignment of the participants and the agreements established between them. This is guidance, not a record of commercial progress or authority.</p>
    </section>
    <header className={composition.toolbar} aria-label="Komaas coordination overview">
      <h2>Commercial Activity</h2>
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
