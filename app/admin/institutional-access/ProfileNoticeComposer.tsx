"use client";

import { useRef, useState } from "react";
import {
  defaultProfileNoticeDraft,
  parseProfileNoticeDraft,
  profileNoticeFields,
  renderProfileAccessNotice,
  type ProfileNoticeDraft,
} from "@/domains/institutional-access/profileAccessNotice";
import styles from "./profile-notice-composer.module.css";

const labels = {
  subject: "Subject",
  salutation: "Salutation",
  message: "Message",
  closing: "Closing",
  signature: "Signature",
};

export function ProfileNoticeComposer({ recipient, disabled, resend, onDispatch }: {
  recipient: string;
  disabled: boolean;
  resend: boolean;
  onDispatch: (draft: ProfileNoticeDraft) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(defaultProfileNoticeDraft);
  const [preview, setPreview] = useState<ProfileNoticeDraft | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const validated = parseProfileNoticeDraft(draft);

  async function dispatch() {
    if (disabled || inFlight.current || !preview || !confirmed) return;
    inFlight.current = true;
    setSending(true);
    setConfirmed(false);
    try {
      await onDispatch(preview);
    } finally {
      inFlight.current = false;
      setSending(false);
      setPreview(null);
      setOpen(false);
    }
  }

  return <div className={styles.composer}>
    {!open ? (
      <button type="button" disabled={disabled} onClick={() => setOpen(true)}>
        Compose access notice
      </button>
    ) : (
      <form onSubmit={event => { event.preventDefault(); void dispatch(); }}>
        <p>To <strong>{recipient}</strong>{resend && " · New audited delivery attempt"}</p>
        <fieldset disabled={disabled || sending}>
          {(Object.keys(labels) as (keyof ProfileNoticeDraft)[]).map(field => (
            <label key={field}>
              {labels[field]}
              <textarea
                rows={field === "message" ? 5 : field === "signature" ? 3 : 1}
                maxLength={profileNoticeFields[field]}
                value={draft[field]}
                required
                onChange={event => {
                  setDraft({ ...draft, [field]: event.target.value });
                  setPreview(null);
                  setConfirmed(false);
                }}
              />
            </label>
          ))}
          <div className={styles.actions}>
            <button type="button" disabled={!validated} onClick={() => {
              setPreview(validated);
              setConfirmed(false);
            }}>Preview email</button>
            <button type="button" onClick={() => {
              setOpen(false);
              setPreview(null);
              setConfirmed(false);
            }}>Close composer</button>
          </div>
          {preview && <>
            <p><strong>Subject</strong> {preview.subject}</p>
            <iframe title="Profile access notice preview" sandbox="" srcDoc={renderProfileAccessNotice(preview).html} />
            <label className={styles.confirm}>
              <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
              I confirm dispatch of this notice to {recipient}.
            </label>
            <button type="submit" disabled={!confirmed}>Dispatch access notice</button>
          </>}
        </fieldset>
        {sending && <p role="status">Requesting provider acceptance…</p>}
      </form>
    )}
  </div>;
}
