"use client";

import { KOMAAS_NETWORK_ENTRIES } from "./KomaasNetworkStage";
import styles from "./komaas-home.module.css";
import { useChamberNavigation } from "../../../src/components/chambers/SharedChamberShell";

/** Projection of the same synthetic Komaas Network fixtures. No DB, issuance, or timers. */
export function KomaasHomeStage({
  onSelect,
}: { onSelect: (id: string) => void }) {
  const navigate = useChamberNavigation();

  function open(id: string, place: string) {
    onSelect(id);
    navigate?.(place);
  }
  const companies = KOMAAS_NETWORK_ENTRIES.filter((entry) => entry.kind === "ASSET_GROUP");
  const introductions = KOMAAS_NETWORK_ENTRIES.filter((entry) => entry.kind === "ROYAL_INTRODUCTION");
  const proposedCarats = companies.reduce((sum, entry) => sum + (entry.proposedCarats ?? 0), 0);

  return <div className={styles.root}>
    <section className={styles.hero} aria-label="Komaas coordination overview">
      <p className={styles.eyebrow}>KOMAAS · COORDINATION HOME</p>
      <h2>Coordination in progress</h2>
      <p>Introductions and diamond-supply proposals are known through a coordination source. Verification, institutional admission, commercial authorization and issuance remain separate.</p>
      <div className={styles.metrics} aria-label="Illustrative sourced coordination totals">
        <div><span>Diamond company leads</span><strong>{String(companies.length).padStart(2, "0")}</strong><small>Identified · not verified</small></div>
        <div><span>Royal introductions</span><strong>{String(introductions.length).padStart(2, "0")}</strong><small>Planned · identities pending</small></div>
        <div><span>Proposed diamonds</span><strong>{proposedCarats.toLocaleString("en-US")} <em>ct</em></strong><small>Indicative only · no verified inventory</small></div>
      </div>
    </section>
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="kk-current-title">
        <p className={styles.eyebrow}>CURRENT WORK</p><h3 id="kk-current-title">In focus</h3>
        <div className={styles.activity}><span>DIAMOND QUALIFICATION</span><h4>Five supplier leads</h4><p>Five organizations named for possible diamond supply, 1,000 carats proposed per company. Corporate, custody and inventory evidence pending.</p><small>Next · Confirm authorized contacts and prepare separate LOE intake invitations</small>
          <p><button type="button" onClick={() => open("asset-01", "matters")}>Open diamond matters →</button></p>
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
      <div className={styles.loeHead}><div><p className={styles.eyebrow}>FRENCH-WARD · PROPOSED LOE WORK</p><h3 id="kk-loe-title">Company-specific LOE intakes</h3></div><span>Status unavailable</span></div>
      <p className={styles.loeNote}>Read-only coordination. Live invitation and submission status is not loaded. Issuance requires separate French-Ward authority.</p>
      <div className={styles.loeGrid}>
        {companies.map((entry, i) => <article key={entry.id} className={styles.loeItem}>
          <span className={styles.ordinal}>{String(i+1).padStart(2,"0")}</span>
          <strong>{entry.name}</strong><small>Diamonds · {entry.proposedCarats?.toLocaleString("en-US")} ct proposed</small>
          <span className={styles.loeState}>LOE · Status unavailable</span>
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
