"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  chamberDraftFields, defaultChamberDraft, renderChamberInvitation, type ChamberPerson,
} from "@/domains/instruments/access/komaasInvitationEmail";
import type { ChamberDelivery } from "@/domains/instruments/access/dispatchKomaasInvitation";
import styles from "./invitation-composer.module.css";

const labels = { subject: "Subject", salutation: "Salutation", message: "Message", closing: "Closing", signature: "Signature" };
const standings: Record<ChamberDelivery, string> = {
  NOT_SENT: "No correspondence recorded",
  IN_PROGRESS: "Dispatch claimed. If this persists, reconcile the recorded attempt before any further dispatch.",
  ACCEPTED: "Accepted by the email provider",
  STOPPED: "Dispatch stopped before delivery. Review invitation standing.",
  REVIEW_REQUIRED: "Delivery unconfirmed. Reconcile the recorded attempt before any further dispatch.",
};

export function InvitationComposer({ person, invitationId, recipient, standing, eligible }: {
  person: ChamberPerson; invitationId: string; recipient: string; standing: ChamberDelivery; eligible: boolean;
}) {
  const router = useRouter();
  const busy = useRef(false);
  const [draft, setDraft] = useState(() => defaultChamberDraft(person));
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState<ChamberDelivery>();
  const status = standing === "NOT_SENT" ? attempt ?? standing : standing;
  const canCompose = eligible && status === "NOT_SENT";
  const valid = Object.values(draft).every(value => value.trim()) && !/[\x00-\x1f\x7f]/.test(draft.subject);

  async function send() {
    if (busy.current || !canCompose || !preview || !valid || !confirmed) return;
    busy.current = true;
    setSending(true);
    setConfirmed(false);
    setMessage("");
    try {
      const response = await fetch("/api/admin/instruments/komaas/invitation-correspondence", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ person, invitationId, draft, confirmed: true }),
      });
      if (!response.ok) throw new Error("Dispatch not confirmed");
      const result = await response.json() as { standing: ChamberDelivery };
      setAttempt(result.standing);
      setOpen(false);
    } catch {
      setMessage("Dispatch could not be confirmed. Check recorded delivery standing before proceeding.");
    } finally {
      busy.current = false;
      setSending(false);
      router.refresh();
    }
  }

  return <section className={styles.composer} aria-label="Invitation correspondence">
    <p role="status">{standings[status]}</p>
    {!eligible && status === "NOT_SENT" && <p>Composition requires an active invitation and configured institutional email.</p>}
    {message && <p role="alert">{message}</p>}
    {canCompose && !open && <button type="button" onClick={() => setOpen(true)}>Compose invitation</button>}
    {canCompose && open && <form onSubmit={event => { event.preventDefault(); void send(); }}>
      <p>To <strong>{recipient}</strong></p>
      {(Object.keys(labels) as (keyof typeof labels)[]).map(key => <label key={key}>{labels[key]}
        <textarea rows={key === "message" ? 5 : key === "signature" ? 3 : 1} maxLength={chamberDraftFields[key]} value={draft[key]}
          required disabled={sending} onChange={event => {
            setDraft({ ...draft, [key]: event.target.value });
            setConfirmed(false);
            setPreview(false);
          }} />
      </label>)}
      <div className={styles.actions}>
        <button type="button" disabled={!valid || sending} onClick={() => setPreview(true)}>Preview email</button>
        <button type="button" disabled={sending} onClick={() => { setOpen(false); setConfirmed(false); }}>Close composer</button>
      </div>
      {preview && valid && <>
        <iframe title="Chamber invitation email preview" sandbox="" srcDoc={renderChamberInvitation(draft).html} />
        <label className={styles.confirm}><input type="checkbox" checked={confirmed} disabled={sending}
          onChange={event => setConfirmed(event.target.checked)} /> I confirm dispatch to the recorded participant.</label>
        <button type="submit" disabled={!confirmed || sending}>{sending ? "Dispatching…" : "Dispatch invitation"}</button>
      </>}
    </form>}
  </section>;
}
