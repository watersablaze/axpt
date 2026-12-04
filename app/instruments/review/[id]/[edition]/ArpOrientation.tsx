import OrientationContents from "./OrientationContents";
import styles from "./orientation.module.css";

const sections = [
  {
    id: "relationship", title: "The Representative Relationship",
    byline: "The intention is clarity before commitment, and clarity throughout participation.",
    articles: [
      ["Representative participation", "French-Ward’s commercial work moves through relationships, introductions, and judgment exercised across institutions, counterparties, and Source-Side relationships. The Authorized Representation Program defines how contribution is recognized, authority is granted, and commercial relationships are attributed."],
      ["Formal representation", "When French-Ward and a prospective participant determine that formal representation is appropriate, written instruments establish the position, authority, scope, and applicable Program terms."],
    ],
  },
  {
    id: "appointment", title: "Appointment, Authority & Identity", byline: "Authority is written.",
    articles: [
      ["Appointment", "Formal participation begins with a written appointment that establishes the participant’s recognized position and scope."],
      ["Appointment Classes", "The applicable Agreement and Appointment Instrument define the purpose and operating scope of each class, such as Registered Commercial Introducer, Authorized Commercial Representative, Transaction Representative, or Commercial Mandate."],
      ["Authority", "Authority is written, limited, and specific. Categories include Access, Introduction, Communication, Presentation, Coordination, Negotiation, Documentary, and Binding Authority. Each applies only as expressly granted."],
      ["Representative Identity & Market Terminology", "An appointed participant may use only the title, role, and authority granted. Market descriptions such as broker, agent, facilitator, or mandate do not confer French-Ward authority. French-Ward’s own capacities remain separate unless granted in writing."],
    ],
  },
  {
    id: "passage", title: "Commercial Passage", byline: "Relationships are attributed. Transactions are assigned.",
    articles: [
      ["Relationship Attribution", "The Relationship Attribution Record recognizes who introduced, developed, or materially contributed to a relationship or opportunity. This record preserves commercial lineage without establishing ownership, exclusivity, or compensation."],
      ["Transaction Assignment", "A Transaction Assignment Notice issued or approved by French-Ward establishes the role and restrictions for a specific transaction or transaction family."],
      ["Economic Participation", "An Authorized Compensation Instrument or another authorized written arrangement establishes any economic entitlement and specifies the beneficiary, calculation basis, earning event, payability, duration, and method of payment."],
      ["Source-Side Passage", "Engagement with French-Ward Source-Side Parties proceeds through the applicable institutional process. Required notice, approval, coordination, accompaniment, or presence must be in place before access proceeds."],
    ],
  },
  {
    id: "standing", title: "Responsibility & Standing", byline: "Responsibility is carried. Standing is recorded.",
    articles: [
      ["Responsibility of Representation", "Representatives communicate accurately, stay within written authority, preserve the commercial chain and its records, disclose material conflicts, and respect applicable legal, compliance, transaction, and Source-Side requirements."],
      ["Clarification Before Action", "When authority, documentation, compliance, settlement, access, or transaction integrity is materially uncertain, seek clarification before acting. Until resolved, remain within the established authority and process."],
      ["Program Standing", "Standing records the current position of a formally admitted participant. It is separate from Appointment Class, authority, Relationship Attribution, Transaction Assignment, and compensation."],
    ],
  },
  {
    id: "entry", title: "Program Entry", byline: "Clarity precedes action. Formal grant precedes participation.",
    articles: [
      ["Inquiry and Orientation", "A prospective participant, relationship, or opportunity comes to French-Ward’s attention. Orientation introduces the Program’s structure, responsibilities, and governing principles."],
      ["Review and Appointment Decision", "French-Ward considers identity, experience, relationships, intended role, conflicts, compliance, and scope. If approved, French-Ward defines the Appointment Class, authority, Standing, scope, term, and restrictions."],
      ["Formalization", "French-Ward prepares the applicable Agreement and Appointment Instrument, assigns the Program docket, and records the formal appointment."],
    ],
  },
];

const standings = [
  ["Active", "Confirmed participation under an approved appointment"],
  ["Provisional", "Participation while further confirmation remains underway"],
  ["Restricted", "Participation subject to defined limitations"],
  ["Suspended", "Activity temporarily paused pending review"],
  ["Expired", "The applicable appointment period has ended"],
  ["Withdrawn", "The participant voluntarily ended participation"],
  ["Revoked", "French-Ward ended the appointment or participation"],
];

const pathway = ["Orientation", "Review", "Acceptance", "Appointment", "ARP Workspace"];

export default function ArpOrientation({ publicationHref }: { publicationHref?: string }) {
  return (
    <main className={styles.desk}>
      <div className={styles.shell}>
        <header className={styles.masthead}>
          <span>French-Ward, Inc.</span><span>AXPT · Document Desk</span>
        </header>
        <div className={styles.reader}>
          <aside className={styles.sidebar} aria-label="Orientation navigation">
            <section className={styles.pathway} aria-labelledby="program-pathway-heading">
              <h2 id="program-pathway-heading">Program Pathway</h2>
              <ol>
                {pathway.map((stage, index) => (
                  <li key={stage} aria-current={index === 0 ? "step" : undefined}>
                    <span className={styles.stageNumber} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <span>{stage}</span>
                  </li>
                ))}
              </ol>
              <p>Informational guide only. The pathway records no individual progress.</p>
            </section>
            <OrientationContents sections={sections.map(({ id, title }) => ({ id, title }))} />
          </aside>
          <div className={styles.readingPane} id="arp-reading-pane" tabIndex={0} aria-label="Orientation reading surface" role="region">
            <div className={styles.cover}>
              <p className={styles.kicker}>Authorized Representation Program</p>
              <h1>Commercial Appointment Orientation</h1>
              <p>FWI-26-RP-PO · Edition 01 · Pre-Appointment / Informational</p>
              <p className={styles.boundary}>This orientation is non-binding. Receipt, review, and navigation confer no candidate intake, appointment, Program Standing, delegated authority, or economic entitlement.</p>
              {publicationHref && <a className={styles.publication} href={publicationHref}>Open supporting publication (PDF)</a>}
            </div>
            <div className={styles.sections}>
            {sections.map(section => (
              <section id={section.id} key={section.id} aria-labelledby={section.id + "-title"}>
                <h2 id={section.id + "-title"}>{section.title}</h2>
                <p className={styles.byline}>{section.byline}</p>
                {section.articles.map(([heading, body]) => <div key={heading}><h3>{heading}</h3><p>{body}</p></div>)}
                {section.id === "standing" && <dl className={styles.standings}>{standings.map(([name, meaning]) =>
                  <div key={name}><dt>{name}</dt><dd>{meaning}</dd></div>)}</dl>}
              </section>
            ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
