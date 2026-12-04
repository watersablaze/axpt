"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LoeReviewRow } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import styles from "./loe-invitations.module.css";

export function LoeInvitationsModule({ rows, presentationPreview = false, executionEnabled = false }: { rows: readonly LoeReviewRow[]; presentationPreview?: boolean; executionEnabled?: boolean }) {
  const canExecute = executionEnabled && !presentationPreview;
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(rows[0]?.id ?? "");
  const selected = rows.find(row => row.id === selectedId) ?? rows[0];
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});

  async function issue(nominationId: string) {
    if (!canExecute || inFlight.current.has(nominationId) || outcomes[nominationId]) return;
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
        router.refresh();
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
    if (!canExecute || inFlight.current.has("delivery-recovery")) return;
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
        router.refresh();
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
    {presentationPreview && <p className={styles.preview}>Administrator preview · Example nomination</p>}
    {!presentationPreview && <p className={styles.preview}>{canExecute ? "Execution ready" : "Read-only · Native LOE execution disabled"}</p>}
    {!presentationPreview && <p className={styles.notice}><a href="/chambers/komaas/institutions">Review commercial institution introductions</a></p>}
    <div className={styles.workspace}>
      <section className={styles.queue} aria-label="Nomination queue">
        <h2>Nomination queue</h2>
        {rows.length ? <ul>{rows.map(row => <li key={row.id}>
          <button type="button" aria-pressed={selected?.id === row.id} onClick={() => setSelectedId(row.id)}>
            <strong>{row.institutionName ?? row.recipientName}</strong>
            <span>{row.reference} · {row.state.replaceAll("_", " ").toLowerCase()}</span>
          </button>
        </li>)}</ul> : <p>No nominations recorded.</p>}
      </section>
      {selected && <article className={styles.detail}>
        <p className={styles.reference}>{selected.reference}</p>
        <h2>{selected.institutionName ?? "Institutional nomination"}</h2>
        <dl>
          <div><dt>Representative</dt><dd>{selected.recipientName}</dd></div>
          <div><dt>Position</dt><dd>{selected.recipientPosition}</dd></div>
          <div><dt>Email</dt><dd>{selected.recipientEmail}</dd></div>
          <div><dt>Nomination</dt><dd className={styles.state}>{selected.state.replaceAll("_", " ").toLowerCase()}</dd></div>
          <div><dt>Invitation</dt><dd>{selected.invitation
            ? <><span className={styles.state}>{selected.invitation.status.toLowerCase()}</span> · {selected.invitation.reference}</>
            : "Awaiting issuance"}</dd></div>
          <div><dt>Submission</dt><dd>{selected.submissionReference ? "Received · " + selected.submissionReference : "Awaiting receipt"}</dd></div>
        </dl>
        {selected.reviewPending && canExecute && <button className={styles.primary} type="button"
          disabled={pending[selected.id] || Boolean(outcomes[selected.id])}
          onClick={() => void issue(selected.id)}>
          {pending[selected.id] ? "Issuing…" : "Approve & issue LOE"}
        </button>}
        {selected.reviewPending && presentationPreview && <p className={styles.reference}>Approval and issuance are available to the authorized French-Ward reviewer.</p>}
      </article>}
    </div>
    {selected && outcomes[selected.id] && <p className={styles.notice} role="status">{outcomes[selected.id]}</p>}
    {canExecute && <section className={styles.management}>
      <h2>Delivery recovery and revocation</h2>
      <form onSubmit={event => {
        event.preventDefault();
        const reference = new FormData(event.currentTarget).get("reference");
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const decision = submitter instanceof HTMLButtonElement && submitter.value === "REVOKE_INVITATION"
          ? "REVOKE_INVITATION" : "RETRY_DELIVERY";
        if (typeof reference === "string") void manageInvitation(reference.trim(), decision);
      }}>
        <label htmlFor="loe-recovery-reference">Issued invitation reference</label>
        <div className={styles.controls}>
          <input key={selected?.id ?? ""} id="loe-recovery-reference" name="reference" defaultValue={selected?.invitation?.reference} required />
          <button type="submit" disabled={recoveryPending}>Retry delivery</button>
          <button type="submit" value="REVOKE_INVITATION" disabled={recoveryPending}>Revoke invitation</button>
        </div>
        {recoveryMessage && <p role="status">{recoveryMessage}</p>}
      </form>
    </section>}
  </section>;
}
