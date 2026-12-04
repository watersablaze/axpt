"use client";

import { useState } from "react";
import type { NominationInput } from "@/domains/institutions/french-ward/commercial/loe/loeApplicationContract";

export function CanonicalLoeNomination({ memberId, nominate }: {
  memberId: string;
  nominate: (input: NominationInput) => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  return <form onSubmit={async event => {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setMessage("");
    try {
      await nominate({
        memberId, recipientName: String(data.get("name") ?? ""),
        recipientEmail: String(data.get("email") ?? ""), recipientPosition: String(data.get("position") ?? ""),
      });
      form.reset();
      setMessage("Nomination recorded for French-Ward review.");
    } catch {
      setMessage("Nomination could not be confirmed. Check the recorded status before retrying.");
    } finally {
      setPending(false);
    }
  }}>
    <h3>Nominate an institutional representative</h3>
    <p>French-Ward reviews this nomination before issuing an invitation.</p>
    <fieldset disabled={pending}>
      <label>Authorized recipient <input name="name" required maxLength={120} /></label>
      <label>Recipient email <input name="email" type="email" required maxLength={254} /></label>
      <label>Recipient position <input name="position" required maxLength={180} /></label>
      <button type="submit">{pending ? "Recording…" : "Record nomination"}</button>
    </fieldset>
    {message && <p role="status">{message}</p>}
  </form>;
}
