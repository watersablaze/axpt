import styles from "./VerificationIdentity.module.css";

export default function VerificationIdentity({ available }: { available: boolean }) {
  return (
    <section className={styles.section} aria-labelledby="fw-verification-identity-heading">
      <p className={styles.coordinate}>FRENCH-WARD / INSTITUTIONAL ASSURANCE</p>
      <h2 id="fw-verification-identity-heading">Verification &amp; Identity</h2>
      <p className={styles.description}>Supporting institutional documentation.</p>
      <div className={styles.document}>
        <div>
          <h3>Bobby French</h3>
          <p>Chief Logistics Officer</p>
          <p className={styles.kind}>Passport · Supporting identity document</p>
        </div>
        {available ? (
          <a className={styles.action} href="/api/french-ward/profile/supporting-document" target="_blank" rel="noopener noreferrer">View passport (PDF)</a>
        ) : (
          <span className={styles.unavailable}>Document unavailable</span>
        )}
      </div>
    </section>
  );
}
