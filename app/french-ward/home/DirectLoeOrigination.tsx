"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function DirectLoeOrigination({ members }: { members: readonly { id: string; name: string }[] }) {
  const router = useRouter();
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
      setStatus("Origination recorded. Open Recipient Nominations for review and issuance.");
      router.refresh();
    } catch {
      setStatus("Origination could not be confirmed. Check institution admission, recipient identity, and existing nominations.");
    } finally { setPending(false); }
  }
  return <details>
    <summary>Originate French-Ward LOE</summary>
    <p>This records the request for review. Issuance is a separate action.</p>
    <p><a href="/french-ward/home?module=loe&amp;desk=admission">Open commercial admission desk</a></p>
    {members.length > 0 && <form onSubmit={originate}>
      <fieldset disabled={pending}>
        <legend>Institution and recipient</legend>
        <label>Admitted institution <select name="memberId" defaultValue="" required>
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
  </details>;
}
