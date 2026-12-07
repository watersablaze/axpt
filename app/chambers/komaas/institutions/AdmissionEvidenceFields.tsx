"use client";

import { useState } from "react";

export function AdmissionEvidenceFields() {
  const [kind, setKind] = useState("ATTESTATION");
  const [externalText, setExternalText] = useState(true);
  const recordText = kind === "ATTESTATION" || (kind === "EXTERNAL_RECORD" && externalText);
  return <fieldset>
    <legend>Supporting institutional evidence</legend>
    <label>Evidence type
      <select name="evidenceType" value={kind} onChange={event => setKind(event.target.value)}>
        <option value="ATTESTATION">Reviewer attestation</option>
        <option value="DOCUMENT">Controlled custody document</option>
        <option value="EXTERNAL_RECORD">Attributable correspondence or external record</option>
      </select>
    </label>
    <label>Evidence title <input name="evidenceTitle" required maxLength={200} /></label>
    <label>Source author or attesting individual <input name="evidenceOriginator" required maxLength={200} /></label>
    <label>Original source date <input name="evidenceDate" type="date" required /></label>
    {kind === "EXTERNAL_RECORD" && <label>
      <input type="checkbox" checked={externalText} onChange={event => setExternalText(event.target.checked)} />
      Record the exact text in the institutional ledger
    </label>}
    {recordText ? <fieldset>
      <legend>Institutional statement</legend>
      <p>Enter the original wording. The system computes the fingerprint of the recorded text.</p>
      <label>{kind === "ATTESTATION" ? "Attestation text" : "Exact correspondence text"}
        <textarea name="evidenceContent" maxLength={12000} required />
      </label>
    </fieldset> : <fieldset>
      <legend>Document custody</legend>
      <p>Supply a controlled source location and its byte fingerprint. The application records your declaration of the fingerprint.</p>
      <label>Controlled source URI <input name="evidenceUri" maxLength={2000} required /></label>
      <label>Reviewer-supplied SHA-256 <input name="evidenceSha256" minLength={64} maxLength={64} pattern="[A-Fa-f0-9]{64}" required /></label>
    </fieldset>}
    <p>Coordination admission records this relationship for review under the existing French-Ward LOE process.</p>
  </fieldset>;
}
