"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { RelationshipContribution } from "@/domains/instruments/access/komaasRelationshipContributionContract";
import styles from "./relationship-workspace.module.css";

export function RelationshipContributions({
  memberId, records, save,
}: {
  memberId: string;
  records: readonly RelationshipContribution[];
  save: (memberId: string, text: string, requestId: string) => Promise<void>;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const pending = useRef<{ id: string; text: string } | null>(null);
  const submitting = useRef(false);

  async function submit() {
    if (submitting.current || !text.trim()) return;
    if (!pending.current || pending.current.text !== text.trim()) {
      pending.current = { id: crypto.randomUUID(), text: text.trim() };
    }
    const request = pending.current;
    submitting.current = true;
    setBusy(true);
    setStatus("");
    try {
      await save(memberId, request.text, request.id);
      pending.current = null;
      setText("");
      setStatus("Contribution recorded.");
      router.refresh();
    } catch {
      setStatus("Recording was not confirmed. Review the record before retrying.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <section className={styles.voice}
    aria-label="Living relationship contributions">
    <h2>Living contributions</h2>
    <p>Internal relationship observations and continuing coordination.
      Contributions do not constitute commercial authorization.</p>
    <form onSubmit={event => {
      event.preventDefault();
      void submit();
    }}>
      <label htmlFor="relationship-contribution">Your contribution</label>
      <textarea id="relationship-contribution"
        value={text} onChange={event => setText(event.target.value)}
        maxLength={3000} rows={4} required disabled={busy}
        style={{ display: "block", width: "100%", marginBlock: ".5rem" }}
      />
      <button className={styles.primary} type="submit"
        disabled={busy || !text.trim()}>
        {busy ? "Recording…" : "Record contribution"}
      </button>
      <p role="status">{status}</p>
    </form>
    {records.length >= 50 && <p>
      Showing the 50 most recent contributions.
      Earlier records remain retained.
    </p>}
    {records.length === 0 && <p>No contributions recorded.</p>}
    {records.map(record => <article key={record.id}
      className={styles.recordBlock}>
      <strong>{record.authorName}</strong>
      <p>{record.capacity} · <time dateTime={record.occurredAt}>
        {record.occurredAt.slice(0, 10)}
      </time></p>
      <p style={{ whiteSpace: "pre-wrap" }}>{record.text}</p>
    </article>)}
  </section>;
}
