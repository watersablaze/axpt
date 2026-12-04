"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { invitationFields, renderInvitation, validateInvitation, type InvitationDraft, type InvitationEdition } from "@/domains/instruments/atelier/correspondence";

const labels = {
  subject: "Subject", salutation: "Salutation", message: "Institutional message",
  closing: "Closing", signature: "Signature",
} as const;

function DispatchButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Dispatching…" : "Confirm and send invitation"}</button>;
}

export default function InvitationComposer({ defaultDraft, edition, from, recipient, dispatchAction }: {
  defaultDraft: InvitationDraft; edition: InvitationEdition; from: string; recipient: string;
  dispatchAction: (form: FormData) => Promise<void>;
}) {
  const [draft, setDraft] = useState(defaultDraft);
  const [preview, setPreview] = useState<InvitationDraft>();
  const [error, setError] = useState("");

  if (preview) {
    const mail = renderInvitation(preview, edition);
    return (
      <section>
        <h2>Email preview</h2>
        <p>From {from}<br />To {recipient}<br /><strong>{mail.subject}</strong></p>
        <iframe srcDoc={mail.html} sandbox="" title="Full invitation email preview" />
        <form action={dispatchAction}>
          {(Object.keys(preview) as (keyof InvitationDraft)[]).map(key => <input key={key} type="hidden" name={key} value={preview[key]} />)}
          <label><span><input type="checkbox" name="confirmed" value="yes" required /> I confirm dispatch to {recipient}.</span></label>
          <DispatchButton />
        </form>
        <button type="button" onClick={() => setPreview(undefined)}>Back to editing</button>
      </section>
    );
  }

  return (
    <section>
      <h2>Compose</h2>
      <p>From {from}<br />To {recipient}</p>
      <form onSubmit={event => {
        event.preventDefault();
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
        {error && <p role="alert">{error}</p>}
        {(Object.keys(labels) as (keyof InvitationDraft)[]).map(key => {
          const props = {
            required: true, maxLength: invitationFields[key], value: draft[key],
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setDraft(previous => ({ ...previous, [key]: event.target.value })),
          };
          return <label key={key}>{labels[key]}{key === "message" || key === "signature"
            ? <textarea {...props} rows={key === "message" ? 5 : 2} />
            : <input {...props} />}</label>;
        })}
        <button type="submit">Preview email</button>
        <button type="button" onClick={() => { setDraft(defaultDraft); setError(""); }}>Restore default message</button>
      </form>
    </section>
  );
}
