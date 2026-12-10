"use client";

import { useState, type FormEvent } from "react";
import styles from "./loe-invitations.module.css";
import { useRouter } from "next/navigation";

export function DirectLoeOrigination({ members, canPrepareNew, selectedInstitution }: { members: readonly { id: string; name: string }[]; canPrepareNew: boolean; selectedInstitution?: string }) {
  const router = useRouter();
  const selected = members.find(member => member.id === selectedInstitution);
  const [existing, setExisting] = useState(Boolean(selected));
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  async function originate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setStatus("");
    try {
      const response = await fetch("/api/french-ward/home/actions/originate-loe", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields),
      });
      if (!response.ok) throw Error();
      const { reference } = await response.json();
      router.push("/french-ward/home?module=loe&review=" + encodeURIComponent(reference));
    } catch {
      setStatus("Origination could not be confirmed. Check institution admission, recipient identity, and existing nominations.");
    } finally { setPending(false); }
  }
  return <section className={`${styles.root} ${styles.creation}`} aria-labelledby="create-loe">
    <h2 id="create-loe">Letters of Expression</h2>
    <p>Institutional admission → Origination → Review → Issuance → Recipient submission → Received expression</p>
    <details open={Boolean(selected)}>
      <summary className={styles.primary}>Create LOE</summary>
      <div className={styles.controls}>
        {canPrepareNew && <a className={styles.primary} href="/french-ward/home?module=loe&amp;desk=admission&amp;prepare=1">Create a new institutional relationship</a>}
        <button type="button" aria-pressed={existing} onClick={() => setExisting(true)}>Select an existing admitted institution</button>
      </div>
      {existing && !members.length && <p>No admitted institutions are available. Start with a new institutional relationship.</p>}
      {existing && members.length > 0 && <form onSubmit={originate}>
      <fieldset disabled={pending}>
        <legend>Institution and recipient</legend>
        <label>Admitted institution <select name="memberId" defaultValue={selected?.id ?? ""} required>
          <option value="" disabled>Select institution</option>
          {members.map(member => <option value={member.id} key={member.id}>{member.name}</option>)}
        </select></label>
        <label>Recipient name <input name="recipientName" required maxLength={120} /></label>
        <label>Canonical AXPT account email <input name="recipientEmail" type="email" required maxLength={254} /></label>
        <label>Recipient capacity <input name="recipientPosition" required maxLength={180} /></label>
        <button type="submit">{pending ? "Recording…" : "Record origination for review"}</button>
      </fieldset>
    </form>}
    <p role="status">{status}</p>
    </details>
  </section>;
}
