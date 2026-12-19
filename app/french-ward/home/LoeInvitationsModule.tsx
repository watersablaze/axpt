"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LoeReviewRow } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";
import { LoeCorrespondenceComposer } from "./LoeCorrespondenceComposer";
import type { InvitationDraft } from "@/domains/institutions/french-ward/commercial/loe/loeCorrespondence";
import styles from "./loe-invitations.module.css";

const stages = [
  { id: "introductions", label: "Commercial Introductions" },
  { id: "nominations", label: "LOE Review" },
  { id: "invitations", label: "Invitation Administration" },
  { id: "received", label: "Received Expressions" },
] as const;
type Stage = typeof stages[number]["id"];

function stageOf(row: LoeReviewRow): Stage {
  if (row.submissionReference) return "received";
  return row.invitation ? "invitations" : "nominations";
}

function standing(row: LoeReviewRow) {
  if (row.submissionReference) return "Expression received";
  if (row.reviewPending) return "Review required";
  if (row.invitation?.status === "ISSUED") return "Awaiting recipient submission";
  return (row.invitation?.status ?? row.state).toLowerCase().replaceAll("_", " ");
}

export function LoeInvitationsModule({ rows, presentationPreview = false, executionEnabled = false, pendingAdmissions, canAdmit, reviewReference }: { rows: readonly LoeReviewRow[]; presentationPreview?: boolean; executionEnabled?: boolean; pendingAdmissions?: number; canAdmit?: boolean; reviewReference?: string }) {
  const canExecute = executionEnabled && !presentationPreview;
  const router = useRouter();
  const reviewRow = reviewReference ? rows.find(row => row.reference === reviewReference) : undefined;
  const [stage, setStage] = useState<Stage>(reviewRow ? stageOf(reviewRow) : "introductions");
  const counts = {
    introductions: pendingAdmissions,
    nominations: rows.filter(row => stageOf(row) === "nominations" && row.reviewPending).length,
    invitations: rows.filter(row => stageOf(row) === "invitations" && row.invitation?.status === "ISSUED").length,
    received: rows.filter(row => stageOf(row) === "received").length,
  };
  const labels = { introductions: canAdmit ? "awaiting your admission review" : "awaiting admission", nominations: canExecute ? "awaiting your review" : "awaiting French-Ward review", invitations: "awaiting recipient", received: "recorded" };
  const visible = rows.filter(row => stageOf(row) === stage);
  const [selectedId, setSelectedId] = useState(reviewRow?.id ?? rows[0]?.id ?? "");
  const selected = visible.find(row => row.id === selectedId) ?? visible[0];
  const actionable = selected?.invitation?.status === "ISSUED" && !selected.submissionReference;
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [feedback, setFeedback] = useState<{ id: string; message: string } | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});

  async function issue(nominationId: string, correspondence: InvitationDraft, pathway: "standalone" | "manifesto") {
    if (!canExecute || inFlight.current.has(nominationId) || outcomes[nominationId]) return;
    inFlight.current.add(nominationId);
    setPending(old => ({ ...old, [nominationId]: true }));
    let message = "Issuance was not confirmed. Refresh the queue before retrying.";
    try {
      const response = await fetch("/api/french-ward/home/actions/review-loe", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nominationId, decision: "APPROVE_AND_ISSUE", correspondence, confirmed: true, pathway }),
      });
      if (response.ok) {
        const receipt: { reference: string; delivery: string } = await response.json();
        message = receipt.delivery === "ACCEPTED"
          ? "Invitation issued. The email provider accepted delivery."
          : "Invitation issued. Email delivery remains unconfirmed.";
        setStage("invitations");
        setSelectedId(nominationId);
        router.refresh();
      }
    } catch {
      // The request may have committed. Refresh to recover the authoritative queue state.
    } finally {
      setFeedback({ id: nominationId, message });
      setOutcomes(old => ({ ...old, [nominationId]: message }));
      setPending(old => ({ ...old, [nominationId]: false }));
      inFlight.current.delete(nominationId);
    }
  }

  async function manageInvitation(reference: string, decision: "RETRY_DELIVERY" | "REVOKE_INVITATION") {
    if (!canExecute || !actionable || !selected || inFlight.current.has("delivery-recovery")) return;
    if (decision === "RETRY_DELIVERY" && !selected.invitation?.canRetry) return;
    const report = (message: string) => setFeedback({ id: selected.id, message });
    if (decision === "REVOKE_INVITATION" && !window.confirm("Revoke this LOE invitation?")) return;
    inFlight.current.add("delivery-recovery");
    setRecoveryPending(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/french-ward/home/actions/review-loe", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, decision }),
      });
      if (!response.ok) throw new Error("LOE_RECOVERY_NOT_CONFIRMED");
      if (decision === "REVOKE_INVITATION") {
        report("Invitation revoked.");
        router.refresh();
        return;
      }
      const receipt: { delivery: string } = await response.json();
      report(receipt.delivery === "ACCEPTED"
        ? "The email provider accepted the invitation."
        : "Email delivery remains unconfirmed.");
      router.refresh();
    } catch {
      report("The change could not be confirmed. Check the updated invitation standing before retrying.");
      router.refresh();
    } finally {
      inFlight.current.delete("delivery-recovery");
      setRecoveryPending(false);
    }
  }

  return <section className={styles.root} aria-label="Letters of Expression">
    <p className={styles.preview}>{presentationPreview ? "Administrator preview · Example nomination" : canExecute ? "Execution ready" : "Read-only · Native LOE execution disabled"}</p>
    <nav className={styles.stages} aria-label="LOE working sequence">
      {stages.map(item => <button key={item.id} type="button" aria-pressed={stage === item.id} onClick={() => setStage(item.id)}>{item.label}{counts[item.id] !== undefined && <small> · {counts[item.id]} {labels[item.id]}</small>}</button>)}
    </nav>
    {feedback && (selected?.id === feedback.id || (!selected && stage === "invitations")) &&
      <p className={styles.notice} role="status">{feedback.message}</p>}
    {stage === "introductions" ? <article className={styles.detail}>
      <h2>Commercial introductions</h2>
      <p>Review preparations from the Chamber, resolve institutional identity and record supporting evidence. Admission adds the institution to the coordination directory. An authorized officer can then originate an LOE, or an authorized Chamber coordinator can nominate a recipient.</p>
      {!presentationPreview && <a className={styles.primary} href="/french-ward/home?module=loe&desk=admission">Open commercial admission desk</a>}
    </article> : <div className={styles.workspace}>
      <section className={styles.queue} aria-label="Record register">
        <h2>{stages.find(item => item.id === stage)?.label}</h2>
        {visible.length ? <ul>{visible.map(row => <li key={row.id}>
          <button type="button" aria-pressed={selected?.id === row.id} onClick={() => setSelectedId(row.id)}>
            <strong>{row.institutionName ?? row.recipientName}</strong>
            <span>{row.recipientName} · <span className={styles.state}>{standing(row)}</span></span>
          </button>
        </li>)}</ul> : <p>{stage === "received" ? "No expressions received yet." : stage === "invitations" ? "No issued invitations to administer." : "No nominations in the register. The Chamber prepares nominations after admission."}</p>}
      </section>
      {selected && <article className={styles.detail}>
        <h2>{selected.institutionName ?? "Institutional nomination"}</h2>
        <p className={styles.state}>{standing(selected)}</p>
        <dl>
          {selected.nominatorName && <div><dt>{selected.directOrigination ? "Originated by" : "Nominated by"}</dt><dd>{selected.nominatorName} · {selected.directOrigination ? "French-Ward" : "Komaas Network"}</dd></div>}
          <div><dt>Representative</dt><dd>{selected.recipientName}</dd></div>
          <div><dt>Position</dt><dd>{selected.recipientPosition}</dd></div>
          <div><dt>Email</dt><dd>{selected.recipientEmail}</dd></div>
          {selected.submissionReference && <div><dt>Persistent receipt</dt><dd>{selected.submissionReference}</dd></div>}
        </dl>
        {selected.submissionReference && <p>The institution’s expression has been recorded. The receipt identifies the accepted submission.</p>}
        {selected.reviewPending && !selected.invitation && canExecute &&
          <LoeCorrespondenceComposer key={selected.id} recipientName={selected.recipientName}
            recipientEmail={selected.recipientEmail} busy={Boolean(pending[selected.id] || outcomes[selected.id])}
            issue={(draft, pathway) => void issue(selected.id, draft, pathway)} />}
        {selected.reviewPending && !canExecute && <p>Awaiting review and issuance by the authorized reviewer when execution is enabled.</p>}
        {actionable && <section className={styles.management}>
          <h3>Delivery recovery</h3>
          <p>{selected.invitation?.deliveryAccepted ? "The email provider accepted delivery. Awaiting recipient submission."
            : "Delivery has not been confirmed. The recipient can submit while the invitation is active."}</p>
          {canExecute && selected.invitation && <div className={styles.controls}>
            {selected.invitation.canRetry && <button type="button" disabled={recoveryPending} onClick={() => void manageInvitation(selected.invitation!.reference, "RETRY_DELIVERY")}>Retry delivery</button>}
            <button type="button" disabled={recoveryPending} onClick={() => void manageInvitation(selected.invitation!.reference, "REVOKE_INVITATION")}>Revoke invitation</button>
          </div>}
        </section>}
        <details className={styles.references}><summary>Record references</summary>
          <dl>
            <div><dt>Nomination</dt><dd>{selected.reference}</dd></div>
            {selected.invitation && <div><dt>Invitation</dt><dd>{selected.invitation.reference}</dd></div>}
          </dl>
        </details>
      </article>}
    </div>}
  </section>;
}
