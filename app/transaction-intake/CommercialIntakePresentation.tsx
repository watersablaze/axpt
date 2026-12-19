import Link from "next/link";
import TransactionIntakeForm from "./TransactionIntakeForm";
import CommercialIntakeAccessRequest from "./CommercialIntakeAccessRequest";
import styles from "./transaction-intake.module.css";
import accessStyles from "./commercial-intake-access.module.css";

export default function CommercialIntakePresentation({
  allowed, readOnly = false, interactivePreview = false, showPreviewNotice = true, backHref = "/representative",
  referralCode = "", representativeName = "", program = "",
  initialName = "", initialEmail = "",
}: {
  allowed: boolean; readOnly?: boolean; interactivePreview?: boolean; showPreviewNotice?: boolean; backHref?: string;
  referralCode?: string; representativeName?: string; program?: string;
  initialName?: string; initialEmail?: string;
}) {
  if (!allowed) {
    return (
      <main className={accessStyles.page}>
        <CommercialIntakeAccessRequest initialName={initialName} initialEmail={initialEmail} />
      </main>
    );
  }
  return (
    <main className={styles.page}>
      <header className={styles.instrumentMasthead}>
        <div className={styles.mastheadInner}>
          <Link
            href="/french-ward"
            className={styles.returnLink}
          >
            <span aria-hidden="true">←</span>
            <span>French-Ward</span>
          </Link>
          <div className={styles.issuer}>
            <div>
              <p>French-Ward, Inc.</p>
              <span>
                Commercial Relations & Transaction Preparation
              </span>
            </div>
          </div>

          <div className={styles.documentMeta}>
            <span>
              Preliminary commercial intent
            </span>
            <strong>V4 / 2026</strong>
          </div>
        </div>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <p className={styles.kicker}>
            Commercial Relations
          </p>

          <h1>Letter of Intent</h1>

          <p className={styles.heroLead}>
            Present your purchase requirements and proposed commercial arrangements for French-Ward’s review.
          </p>
        </div>
      </section>

      {readOnly && showPreviewNotice ? (
        <aside aria-label="LOI preview notice" className={styles.previewNotice}>
          <Link href={backHref} className={styles.previewReturn}>← Return to review</Link>
          <p >Read-only LOI preview · Fields and submission are disabled.</p>
          <p >Include LOI access in the buyer invitation to let that recipient open the form through their secure invitation.</p>
        </aside>
      ) : null}
      {allowed ? (
        <>
          <nav
            className={styles.instrumentNav}
            aria-label="Transaction intake sections"
          >
            <div>
              <a href="#counterparty">Identity</a>
              <a href="#transaction">Purchase</a>
              <a href="#delivery">Delivery</a>
              <a href="#settlement">Settlement</a>
              <a href="#readiness">Documents</a>
              <a href="#submission">Submission</a>
            </div>
          </nav>

          <TransactionIntakeForm
            readOnly={readOnly}
            interactivePreview={interactivePreview}
            initialReferralCode={
              referralCode
            }
            initialRepresentativeName={
              representativeName
            }
            initialProgram={
              program
            }
          />
        </>
      ) : (
        <CommercialIntakeAccessRequest
          initialName={
            initialName
          }
          initialEmail={
            initialEmail
          }
        />
      )}
    </main>
  );
}
