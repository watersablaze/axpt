"use client";

import { useState } from "react";
import { defaultLoeDraft, loeCorrespondence, loeMailFields, openThresholdCorrespondence, openThresholdDraft, parseLoeDraft, type InvitationDraft } from "@/domains/institutions/french-ward/commercial/loe/loeCorrespondence";
import styles from "./loe-invitations.module.css";

const labels = { subject: "Subject", salutation: "Salutation", message: "Message", closing: "Closing", signature: "Signature" };

export function LoeCorrespondenceComposer({ recipientName, recipientEmail, busy, issue }: {
  recipientName: string; recipientEmail: string; busy: boolean; issue: (draft: InvitationDraft, pathway: "standalone" | "manifesto") => void;
}) {
  const [draft, setDraft] = useState({ ...defaultLoeDraft, salutation: ("Dear " + recipientName).slice(0, 179) + "," });
  const [preview, setPreview] = useState<InvitationDraft>();
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [pathway, setPathway] = useState<"standalone" | "manifesto">("standalone");
  const previewMail = preview && (pathway === "manifesto"
    ? openThresholdCorrespondence(preview)
    : loeCorrespondence(preview));
  return <details className={styles.correspondence}>
    <summary>Prepare invitation correspondence</summary>
    <label>Recipient pathway
      <select value={pathway} disabled={busy} onChange={event => {
        const next = event.currentTarget.value === "manifesto" ? "manifesto" : "standalone";
        const previousDefaults = pathway === "manifesto" ? openThresholdDraft : defaultLoeDraft;
        const nextDefaults = next === "manifesto" ? openThresholdDraft : defaultLoeDraft;
        setDraft(current => ({
          ...current,
          subject: current.subject === previousDefaults.subject ? nextDefaults.subject : current.subject,
          message: current.message === previousDefaults.message ? nextDefaults.message : current.message,
          signature: current.signature === previousDefaults.signature ? nextDefaults.signature : current.signature,
        }));
        setPathway(next);
        setPreview(undefined);
        setConfirmed(false);
      }}>
        <option value="standalone">Standalone Letter of Expression</option>
        <option value="manifesto">Eco-Nommo Manifesto followed by Expression</option>
      </select>
    </label>
    <p>To {recipientEmail}. Previewing does not issue an invitation or send email.</p>
    {(Object.keys(labels) as (keyof InvitationDraft)[]).map(field => <label key={field}>
      {labels[field]}
      <textarea rows={field === "message" ? 5 : field === "signature" ? 2 : 1} value={draft[field]} maxLength={loeMailFields[field]}
        disabled={busy} onChange={event => {
          setDraft({ ...draft, [field]: event.target.value });
          setPreview(undefined);
          setConfirmed(false);
        }} />
    </label>)}
    <button type="button" disabled={busy} onClick={() => {
      try { setPreview(parseLoeDraft(draft)); setError(""); }
      catch { setError("Complete all correspondence fields and check the subject."); }
    }}>Preview email</button>
    {error && <p role="alert">{error}</p>}
    {preview && previewMail && <div>
      <strong>{previewMail.subject}</strong>
      {pathway === "manifesto" && <iframe className={styles.styledMailPreview}
        title="Eco-Nommo invitation preview" sandbox="" srcDoc={openThresholdCorrespondence(preview).html} />}
      <details open={pathway === "standalone"}>
        <summary>Plain-text alternative</summary>
        <pre className={styles.mailPreview}>{previewMail.text}</pre>
      </details>
      <label className={styles.confirmIssue}><input type="checkbox" checked={confirmed} disabled={busy}
        onChange={event => setConfirmed(event.target.checked)} />I confirm issuance and email dispatch to this recipient.</label>
      <button type="button" className={styles.primary} disabled={!confirmed || busy} onClick={() => issue(preview, pathway)}>
        {busy ? "Issuing…" : "Approve, issue and send"}
      </button>
    </div>}
  </details>;
}
