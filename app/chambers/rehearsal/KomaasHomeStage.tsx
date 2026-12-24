"use client";

import { KOMAAS_NETWORK_ENTRIES, type KomaasNetworkEntry } from "./KomaasNetworkStage";
import styles from "./komaas-home.module.css";
import composition from "../komaas/relationship-workspace.module.css";
import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";

export function KomaasHomeStage({
  onSelect, entries = KOMAAS_NETWORK_ENTRIES, admittedCount = 0, awareness = [], welcomeDismissed = false, dismissWelcome, preview = false, participantName,
}: { onSelect: (id: string) => void; entries?: readonly KomaasNetworkEntry[]; admittedCount?: number; welcomeDismissed?: boolean; dismissWelcome?: () => void; preview?: boolean; participantName?: string; awareness?: readonly {label: string; ids: readonly string[]}[] }) {
  const navigate = useChamberNavigation();

  function open(id: string, place: string) {
    onSelect(id);
    navigate?.(place);
  }
  const companies = entries.filter((entry) => entry.kind === "ASSET_GROUP");

  return <div className={styles.root}>
    <section className={styles.welcome} aria-label="Chamber welcome">
      <h2>{participantName ? `Welcome, ${participantName}.` : "Welcome to the Chamber."}</h2>
      {welcomeDismissed ? <p>An institutional home for our shared work. <a href="https://axpt.io">Powered by axpt.io.</a></p> : <>
        <p>This is our digital home for genuine, real-world work.</p>
        <p>Here, we gather, coordinate and bring our shared intentions into being:</p>
        <p><strong>Trade. Restoration. Cultural preservation. Building bridges.</strong></p>
        <a href="https://axpt.io">Powered by axpt.io.</a>
        {dismissWelcome && <button type="button" aria-label="Dismiss welcome" title="Dismiss welcome" onClick={dismissWelcome}>×</button>}
      </>}
    </section>
    <section className={styles.foundationHome} aria-label="Institutional foundation">
      <p className={styles.eyebrow}>OUR INSTITUTIONAL FOUNDATION</p>
      <h3>Foundational Partnership Agreement</h3>
      <p>Komaas · French-Ward · KG-FWI-PA-2026-001</p>
      <p>Our shared foundation for institutional engagement, coordination and responsible development.</p>
    </section>
    <section className={styles.passageHome} aria-label="Guiding your network">
      <p className={styles.eyebrow}>GUIDING YOUR NETWORK</p><h3>The institutional passage</h3>
      <p>From introduction to responsible trade, each relationship develops through coordinated steps.</p>
      <ol>{[
        ["Introduce an institution", "Provide its name, representative’s full name and email through the established coordination channel."],
        ["Private reception", "Institutional administration prepares a private invitation."],
        ["Foundational alignment", "The representative reads the Eco-Nommo Manifesto and acknowledges its nine principles."],
        ["Letter of Expression", "The institution presents its minerals, supply capacity, documentation and intentions."],
        ["Institutional review", "Komaas and French-Ward coordinate examination and clarification within their respective authority."],
        ["Continuing relationship", "Correspondence, records and commercial preparation continue according to applicable standing and access."],
        ["Cultivate commercial alignment", "Suitable resources and legitimate commercial counterparts are brought into alignment."],
        ["Advance into trade", "Qualified and authorized undertakings may proceed through the institution’s Commercial Chamber."]
      ].map(([title,detail])=><li key={title}><strong>{title}</strong><p>{detail}</p></li>)}</ol>
      <p>Each opportunity develops according to readiness, alignment and agreed arrangements. These steps do not confer authority or automatic progression.</p>
    </section>
    <section className={styles.homeLinks} aria-label="Continuing coordination">
      <div><h3>Your network</h3><p>Institutions and continuing relationships.</p><button type="button" onClick={()=>navigate?.("network")}>Open Network</button></div>
      <div><h3>Institutional matters</h3><p>Correspondence and coordination.</p><button type="button" onClick={()=>navigate?.("matters")}>Open Matters</button></div>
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
