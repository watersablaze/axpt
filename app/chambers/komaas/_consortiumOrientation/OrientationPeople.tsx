const people = [
  {
    name: "Prof. Komana Shalanatjo Andries Ngoato III",
    role: "King Komana · Foundational Partner · Komaas Network Leadership",
    practice: "Guides institutional relationships, introductions and representative designation. Sustains the foundational partnership and the independent economic participation of institutions.",
    icon: "network",
  },
  {
    name: "Bobby R. French",
    role: "Vice President · Chief Logistics Officer",
    practice: "Opens credible opportunities through field engagement, relationship origination, resource coordination and logistics.",
    icon: "movement",
  },
  {
    name: "Jens Peter Thomsen",
    role: "Authorized Commercial Representative · French-Ward Mandate",
    practice: "Supports institutional communication, structured follow-through, documentary preparation and routing to authorized review.",
    icon: "documents",
  },
  {
    name: "Jamal J. Ward",
    role: "President · Chief Strategic Officer · Cultural Custodian",
    practice: "Guides executive strategy and authorized commercial decisions, preserving foundational alignment, purpose and long-term interests.",
    icon: "direction",
  },
  {
    name: "Lawrence R. Williams, Jr.",
    role: "Legal & Fiduciary Coordination",
    practice: "Supports legal review, fiduciary safeguards, reconciliation and settlement readiness before commitments progress.",
    icon: "balance",
  },
  {
    name: "Ma’yá Siobhán Redding",
    role: "AXPT Founder · System Architect · Digital Infrastructure Administrator",
    practice: "Establishes the common operational architecture, maintaining documentary continuity, accountability and authorized coordination.",
    icon: "architecture",
  },
] as const;

function RoleIcon({ kind }: { kind: typeof people[number]["icon"] }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    {kind === "network" && <><path d="M12 6v5M5 17l7-6 7 6" /><circle cx="12" cy="4" r="2" /><circle cx="5" cy="19" r="2" /><circle cx="19" cy="19" r="2" /></>}
    {kind === "movement" && <><path d="M3 16h5l3-8h10M17 4l4 4-4 4" /><circle cx="3" cy="16" r="1.5" /></>}
    {kind === "documents" && <><path d="M6 3h9l4 4v14H6zM15 3v5h4M9 12h7M9 16h7" /></>}
    {kind === "direction" && <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>}
    {kind === "balance" && <><path d="M12 3v17M6 21h12M4 7h16M7 7l-4 7h8zM17 7l-4 7h8z" /></>}
    {kind === "architecture" && <><path d="m12 3 9 5v9l-9 5-9-5V8zM3 8l9 5 9-5M12 13v9M7.5 10.5l9-5" /></>}
  </svg>;
}

export function OrientationPeople() {
  return <section className="people-panel refined-people" aria-labelledby="people-title">
    <div className="people-intro">
      <h2 id="people-title">The people behind the movement.</h2>
      <p>Complementary responsibilities. Distinct authority. A common operational environment.</p>
    </div>
    <div className="people-roster">
      {people.map(person => <article className="person" key={person.name}>
        <span className="person-icon"><RoleIcon kind={person.icon} /></span>
        <div className="person-copy">
          <h3>{person.name}</h3>
          <p className="person-role">{person.role}</p>
          <p className="person-practice">{person.practice}</p>
        </div>
      </article>)}
    </div>
    <p className="coordination-note">Institutional and field engagement, documentary follow-through, and strategic, legal and commercial progression converge through AXPT and its authorized records. This is functional coordination, not a reporting hierarchy or delegation of new authority.</p>
    <section className="documentary-practice" aria-labelledby="documentary-practice-title">
      <h3 id="documentary-practice-title">Documentary continuity.</h3>
      <p>Institutional particulars, resource documentation, supporting evidence and administrative correspondence are maintained within a coherent, authorized relationship record.</p>
      <p>At official onboarding, relationship-scoped Document Drop will provide the common documentary reception channel for continuing institutional relationships established through Manifesto acknowledgement and the Letter of Expression.</p>
      <p><strong>Structured intake.</strong> Jens Peter Thomsen, acting under his French-Ward mandate, assists with documentary collection, preparation and routing to authorized review. Institutions may also submit through their directly authorized reception channels.</p>
      <p>Operational availability remains subject to separate release and relationship-specific authorization.</p>
      <p className="documentary-boundary">Documentary reception does not constitute commercial approval, verification of ownership or authority to transact.</p>
    </section>
  </section>;
}
