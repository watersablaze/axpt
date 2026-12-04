"use client";

import { useRef, useState } from "react";
import type { LoeReviewRow } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import styles from "./loe-invitations.module.css";

export function LoeInvitationsModule({ rows, presentationPreview = false }: { rows: readonly LoeReviewRow[]; presentationPreview?: boolean }) {
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});

  async function issue(nominationId: string) {
    if (presentationPreview || inFlight.current.has(nominationId) || outcomes[nominationId]) return;
    inFlight.current.add(nominationId);
    setPending(old => ({ ...old, [nominationId]: true }));
    let message = "Issuance was not confirmed. Refresh the queue before retrying.";
    try {
      const response = await fetch("/api/french-ward/home/actions/review-loe", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nominationId, decision: "APPROVE_AND_ISSUE" }),
      });
      if (response.ok) {
        const receipt: { reference: string; delivery: string } = await response.json();
        message = receipt.delivery === "ACCEPTED"
          ? "Invitation issued and accepted by the email provider. " + receipt.reference
          : "Invitation issued. Email delivery was not confirmed. " + receipt.reference;
      }
    } catch {
      // The request may have committed. Refresh to recover the authoritative queue state.
    } finally {
      setOutcomes(old => ({ ...old, [nominationId]: message }));
      setPending(old => ({ ...old, [nominationId]: false }));
      inFlight.current.delete(nominationId);
    }
  }

  async function manageInvitation(reference: string, decision: "RETRY_DELIVERY" | "REVOKE_INVITATION") {
    if (presentationPreview || inFlight.current.has("delivery-recovery")) return;
    if (decision === "REVOKE_INVITATION" && !window.confirm("Revoke this LOE invitation?")) return;
    inFlight.current.add("delivery-recovery");
    setRecoveryPending(true);
    setRecoveryMessage("");
    try {
      const response = await fetch("/api/french-ward/home/actions/review-loe", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, decision }),
      });
      if (!response.ok) throw new Error("LOE_RECOVERY_NOT_CONFIRMED");
      if (decision === "REVOKE_INVITATION") {
        setRecoveryMessage("Invitation revoked.");
        return;
      }
      const receipt: { delivery: string } = await response.json();
      setRecoveryMessage(receipt.delivery === "ACCEPTED"
        ? "The email provider accepted the invitation."
        : "Email delivery remains unconfirmed.");
    } catch {
      setRecoveryMessage("The change could not be confirmed.");
    } finally {
      inFlight.current.delete("delivery-recovery");
      setRecoveryPending(false);
    }
  }

  return <section className={styles.root} aria-label="LOE invitations">
    <h2>LOE invitations</h2>
    <form onSubmit={event => {
      event.preventDefault();
      const reference = new FormData(event.currentTarget).get("reference");
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      const decision = submitter instanceof HTMLButtonElement && submitter.value === "REVOKE_INVITATION"
        ? "REVOKE_INVITATION" : "RETRY_DELIVERY";
      if (typeof reference === "string") void manageInvitation(reference.trim(), decision);
    }}>
      <label htmlFor="loe-recovery-reference">Issued invitation reference</label>
      <input disabled={presentationPreview} id="loe-recovery-reference" name="reference" required />
      <button type="submit" disabled={presentationPreview || recoveryPending}>Retry delivery</button>
      {!presentationPreview && <button type="submit" value="REVOKE_INVITATION" disabled={recoveryPending}>
        Revoke invitation
      </button>}
      {recoveryMessage && <p role="status">{recoveryMessage}</p>}
    </form>
    {rows.length === 0 ? <p>No nominations awaiting review.</p> : rows.map(row => (
      <article key={row.id} className={styles.row}>
        <h3>{row.reference}</h3>
        <p>{row.recipientName} · {row.recipientPosition}</p>
        <p>{row.recipientEmail}</p>
        <p>{row.state}</p>
        {row.reviewPending && <button type="button"
          disabled={presentationPreview || pending[row.id] || Boolean(outcomes[row.id])}
          onClick={() => void issue(row.id)}>
          {pending[row.id] ? "Issuing…" : "Approve & Issue LOE"}
        </button>}
        {outcomes[row.id] && <p role="status">{outcomes[row.id]}</p>}
      </article>
    ))}
  </section>;
}
