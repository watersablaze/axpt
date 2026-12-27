import styles from "./orientation.module.css";

export function NominationAcknowledgment() {
  return <label className={styles.check}>
    <input type="checkbox" name="nominationAcknowledged" value="yes" />
    <span>I accept responsibility for nominating LOE recipients under the Komaas–French-Ward partnership, within my scoped authority. French-Ward retains review and issuance.</span>
  </label>;
}

export function FoundationalOrientation({
  agreementSha256, invitationId, refreshRequired, acknowledge, nominationAcknowledgment = false, participantName, acknowledged = false, agreementHref,
}: {
  participantName?: string;
  acknowledged?: boolean;
  agreementHref?: "/chambers/komaas/personal/agreement";
  agreementSha256: string;
  invitationId: string;
  refreshRequired?: boolean;
  nominationAcknowledgment?: boolean;
  acknowledge?: (formData: FormData) => Promise<void>;
}) {
  const acknowledgement = <label className={styles.check}>
    <input type="checkbox" name="acknowledged" value="yes" required />
    <span>I acknowledge the conditions of foundational participation.</span>
  </label>;

  return <section className={agreementHref ? `${styles.orientation} ${styles.personal}` : styles.orientation} aria-labelledby="orientation-title">
    <header>
      <p className={styles.eyebrow}>Komaas Chamber · Foundational participation</p>
      {participantName && <div className={styles.recognition}><p className={styles.eyebrow}>In recognition of</p><p className={styles.participant}>{participantName}</p></div>}
      <h1 id="orientation-title">Welcome to your AXPT Coordination Chamber.</h1>
      <p className={styles.subtitle}>An institutional home for our shared work.</p>
      <p className={styles.partnership}>Komaas Group of Companies <span aria-hidden="true">·</span> French-Ward, Inc.</p>
    </header>
    <p>Join a shared workspace for institutional engagement, project coordination and a common record of the partnership’s work.</p>
    {refreshRequired && <p role="alert">Your invitation or agreement has changed. Review the current conditions before entering.</p>}
    <details open>
      <summary>Participation conditions</summary>
      <p>Foundational access is personal and attributable. Participate within your recognized institutional capacity and respect the distinct authority of each partner.</p>
      <p>Project commitments follow approved Project Agreements and applicable mandates. Delegated actions and financial operations follow their own documented authorizations.</p>
    </details>
    <section className={styles.foundation} aria-label="Partnership foundation">
      <h2>Partnership foundation</h2>
      <p>Partnership Agreement, November 2026 · KG-FWI-PA-2026-001. Clauses 2(a), 2(c), 2(e)(V), 2(f) and 2(g) address project coordination, institutional engagement, AXPT coordination and records, authorized representation, and stakeholder development.</p>
      {agreementHref && (
        <p>
          <a href={agreementHref}
             target="_blank"
             rel="noopener noreferrer">
            Read the executed Partnership Agreement (PDF)
          </a>
        </p>
      )}
    </section>
    <details className={styles.technical}>
      <summary>Technical verification</summary>
      <dl>
        <dt>Executed agreement SHA-256</dt><dd><code>{agreementSha256}</code></dd>
        <dt>Invitation reference</dt><dd><code>{invitationId}</code></dd>
      </dl>
    </details>
    {acknowledged
      ? <p role="status">Foundational participation acknowledged.</p>
      : acknowledge
      ? <form action={acknowledge}>{acknowledgement}{nominationAcknowledgment && <NominationAcknowledgment />}<button type="submit">Enter Chamber <span aria-hidden="true">→</span></button></form>
      : <div className={styles.previewActions}>{acknowledgement}<button type="button" disabled>Enter Chamber <span aria-hidden="true">→</span></button></div>}
  </section>;
}
