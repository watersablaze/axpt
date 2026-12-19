"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { invitationFields, renderInvitation, validateInvitation, type InvitationDraft, type InvitationEdition } from "@/domains/instruments/atelier/correspondence";

const labels = {
  subject: "Subject", salutation: "Salutation", message: "Institutional message",
  closing: "Closing", signature: "Signature",
} as const;

function DispatchButton({ resend }: { resend: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Dispatching…" : resend ? "Confirm and resend invitation" : "Confirm and send invitation"}</button>;
}

export default function InvitationComposer({ defaultDraft, edition, from, recipient, dispatchAction, draftStorageKey, resend = false }: {
  defaultDraft: InvitationDraft; edition: InvitationEdition; from: string; recipient: string;
  dispatchAction: (form: FormData) => Promise<void>;
  draftStorageKey?: string; resend?: boolean;
}) {
  const [draft, setDraft] = useState(defaultDraft);
  const latestDraft = useRef(defaultDraft);
  const [loadedKey, setLoadedKey] = useState<string>();
  const ready = !draftStorageKey || loadedKey === draftStorageKey;
  const [preview, setPreview] = useState<InvitationDraft>();
  const [error, setError] = useState("");

  useEffect(() => {
    if (!draftStorageKey) return;
    try {
      const stored = sessionStorage.getItem(draftStorageKey);
      if (!stored) return;
      const candidate = JSON.parse(stored) as Partial<InvitationDraft> | null;
      if (candidate && Object.keys(labels).every(key => {
        const field = key as keyof InvitationDraft;
        const value = candidate[field];
        return typeof value === "string" && value.length <= invitationFields[field];
      })) {
        latestDraft.current = candidate as InvitationDraft;
        setDraft(latestDraft.current);
      }
    } catch {
      // The current in-page draft remains usable when storage is unavailable.
    } finally {
      setLoadedKey(draftStorageKey);
    }
  }, [draftStorageKey]);

  function updateDraft(field: keyof InvitationDraft, value: string) {
    const next = { ...latestDraft.current, [field]: value };
    latestDraft.current = next;
    setDraft(next);
    if (draftStorageKey) {
      try { sessionStorage.setItem(draftStorageKey, JSON.stringify(next)); } catch {}
    }
  }

  function restoreDefault() {
    latestDraft.current = defaultDraft;
    setDraft(defaultDraft);
    setError("");
    if (draftStorageKey) {
      try { sessionStorage.removeItem(draftStorageKey); } catch {}
    }
  }

  if (preview) {
    const mail = renderInvitation(preview, edition);
    return (
      <section>
        <h2>Email preview</h2>
        <p>From {from}<br />To {recipient}<br /><strong>{mail.subject}</strong></p>
        <iframe srcDoc={mail.html} sandbox="" title="Full invitation email preview" />
        <form action={dispatchAction}>
          {(Object.keys(preview) as (keyof InvitationDraft)[]).map(key => <input key={key} type="hidden" name={key} value={preview[key]} />)}
          <label><span><input type="checkbox" name="confirmed" value="yes" required /> {resend ? "I confirm resend under the existing permission to" : "I confirm dispatch to"} {recipient}.</span></label>
          <DispatchButton resend={resend} />
        </form>
        <button type="button" onClick={() => setPreview(undefined)}>Back to editing</button>
      </section>
    );
  }

  return (
    <section>
      <h2>{resend ? "Compose a resend" : "Compose"}</h2>
      {draftStorageKey && <p>Draft edits stay in this browser tab.</p>}
      <p>From {from}<br />To {recipient}</p>
      <form onSubmit={event => {
        event.preventDefault();
        if (!ready) return;
        const prepared = {
          subject: draft.subject.trim(), salutation: draft.salutation.trim(), message: draft.message.trim(),
          closing: draft.closing.trim(), signature: draft.signature.trim(),
        };
        try {
          validateInvitation(prepared);
          setError("");
          setPreview(prepared);
        } catch {
          setError("Complete every field and keep the subject on one line.");
        }
      }}>
        <fieldset disabled={!ready} aria-busy={!ready}>
        {error && <p role="alert">{error}</p>}
        {(Object.keys(labels) as (keyof InvitationDraft)[]).map(key => {
          const props = {
            required: true, maxLength: invitationFields[key], value: draft[key],
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              updateDraft(key, event.target.value),
          };
          return <label key={key}>{labels[key]}{key === "message" || key === "signature"
            ? <textarea {...props} rows={key === "message" ? (draftStorageKey ? 12 : 5) : 2} />
            : <input {...props} />}</label>;
        })}
        <button type="submit">Preview email</button>
        <button type="button" onClick={restoreDefault}>Restore default message</button>
        </fieldset>
      </form>
    </section>
  );
}
