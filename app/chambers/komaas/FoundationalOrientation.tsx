export function FoundationalOrientation({
  agreementSha256, invitationId, refreshRequired, acknowledge,
}: {
  agreementSha256: string;
  invitationId: string;
  refreshRequired?: boolean;
  acknowledge?: () => Promise<void>;
}) {
  return <main style={{maxWidth:740,margin:"3rem auto",padding:"1.5rem",overflowWrap:"anywhere"}}>
      <h1>Foundational Participation &amp; Institutional Orientation</h1>
      {refreshRequired && <p role="alert">The participation invitation or agreement has changed. Review the current decision below before acknowledging.</p>}
      <p>Komaas Group of Companies and French-Ward, Inc. · Partnership Agreement, November 2026.</p>
      <p>This orientation admits you to a shared institutional coordination workspace.
         It does not grant LOE nomination, Treasury, financial execution, investment commitment, or commercial signing authority.</p>
      <details open><summary>Expand foundational participation decision</summary>
        <section>
          <h2>Partnership basis</h2>
          <p>Agreement KG-FWI-PA-2026-001. Clauses 2(a), 2(c), 2(e)(V), 2(f) and 2(g):
             joint project coordination, institutional engagement, AXPT canonical coordination and records,
             authorized representation, and stakeholder development.</p>
          <h2>Workspace conditions</h2>
          <p>Access is personal and attributable; respect each institution's separate authority.
             Project commitments require approved Project Agreements and applicable mandates.
             Financial and Treasury operations remain separately controlled.</p>
          <p>Executed agreement SHA-256: <code>{agreementSha256}</code></p>
          <p>Invitation reference: <code>{invitationId}</code></p>
          <p>By acknowledging, you consent only to personal foundational workspace participation
             and the conditions presented above. No delegated operational authority is conferred.</p>
        </section>
      </details>
      {acknowledge ? <form action={acknowledge}>
        <button type="submit">I acknowledge the foundational participation conditions and enter</button>
      </form> : <button type="button" disabled>I acknowledge the foundational participation conditions and enter</button>}
    </main>;
}
