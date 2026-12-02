"use client";

import { useState } from "react";
import { LoeIntakeForm } from "../LoeIntakeForm";

type OpenInvitation = (credential: string) => Promise<{ reference: string; organization: string } | null>;

export default function LoeRecipientClient({ openInvitation }: { openInvitation: OpenInvitation }) {
  const [invitation, setInvitation] = useState<Awaited<ReturnType<OpenInvitation>>>(null);
  const [credential, setCredential] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [denied, setDenied] = useState(false);

  if (receipt) return <p role="status">Letter of Expression received. Receipt {receipt}.</p>;

  if (invitation) {
    return <LoeIntakeForm
      context={{
        id: invitation.reference, organization: invitation.organization,
        commodity: "Natural resources", coordinationSource: "Komaas Chamber",
        partnership: "the Komaas–French-Ward partnership",
      }}
      values={values}
      onChange={setValues}
      protectedSubmit={async particulars => {
        const response = await fetch(
          "/api/french-ward/loe/" + encodeURIComponent(invitation.reference) + "/submit",
          { method: "POST", credentials: "same-origin", cache: "no-store",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential, particulars }) },
        );
        if (!response.ok) throw new Error("LOE_SUBMISSION_NOT_CONFIRMED");
        const result: unknown = await response.json();
        if (!result || typeof result !== "object" || !("reference" in result) ||
            typeof result.reference !== "string" || !result.reference.startsWith("LOE-SUB-")) {
          throw new Error("LOE_SUBMISSION_NOT_CONFIRMED");
        }
        setCredential("");
        setReceipt(result.reference);
      }}
    />;
  }

  return <form onSubmit={async event => {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const credential = new FormData(form).get("credential");
    if (typeof credential !== "string") return;
    setPending(true);
    setDenied(false);
    try {
      const result = await openInvitation(credential);
      form.reset();
      if (result) {
        setCredential(credential);
        setInvitation(result);
      }
      else setDenied(true);
    } catch {
      setDenied(true);
    } finally {
      setPending(false);
    }
  }}>
    <label htmlFor="loe-credential">Invitation credential</label>
    <input id="loe-credential" name="credential" type="password" autoComplete="off" required />
    <button type="submit" disabled={pending}>{pending ? "Checking…" : "Open invitation"}</button>
    {denied && <p role="alert">This invitation could not be opened.</p>}
  </form>;
}
