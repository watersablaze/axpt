import OrientationContents from "./OrientationContents";
import styles from "./orientation.module.css";

const appointmentClasses = ["Registered Commercial Introducer", "Authorized Commercial Representative", "Transaction Representative", "Commercial Mandate"];

const authorities = [
  ["Access", "Engage with designated information or resources."],
  ["Introduction", "Introduce commercial relationships or opportunities."],
  ["Communication", "Communicate within an authorized capacity."],
  ["Presentation", "Present approved institutional or commercial materials."],
  ["Coordination", "Coordinate designated commercial activities."],
  ["Negotiation", "Participate in authorized commercial negotiations."],
  ["Documentary", "Exercise expressly granted documentary functions."],
  ["Binding", "Undertake expressly authorized binding actions."],
];

const standings = [
  ["Active", "Confirmed participation under an approved appointment."],
  ["Provisional", "Participation while further confirmation remains underway."],
  ["Restricted", "Participation subject to defined limitations."],
  ["Suspended", "Activity temporarily paused pending review."],
  ["Expired", "The applicable appointment period has ended."],
  ["Withdrawn", "Participation voluntarily concluded."],
  ["Revoked", "Appointment or participation ended by French-Ward."],
];

const pathway = [
  ["Orientation", "Become acquainted with the Program, its principles and possibilities."],
  ["Review", "Consider identity, experience, relationships, intentions and appropriate participation."],
  ["Acceptance", "Establish mutual alignment and consider the applicable Program agreements."],
  ["Appointment", "Formalize the approved position, authority, Standing and scope through written instruments."],
  ["ARP Workspace", "Enter the designated operating environment for authorized representative participation."],
];

function ReferenceTable({ caption, firstColumn, secondColumn, rows }: {
  caption: string; firstColumn: string; secondColumn: string; rows: string[][];
}) {
  return (
    <table className={styles.referenceTable} aria-label={caption}>
      <thead><tr><th scope="col">{firstColumn}</th><th scope="col">{secondColumn}</th></tr></thead>
      <tbody>{rows.map(([name, description]) => <tr key={name}><th scope="row">{name}</th><td>{description}</td></tr>)}</tbody>
    </table>
  );
}

const sections = [
  { id: "relationship", title: "The Representative Relationship", byline: "Clarity before commitment. Clarity throughout participation.", body: (
    <>
      <p>French-Ward's commercial work moves through relationships built over time, introductions made in trust, judgment exercised across distance and individuals willing to carry opportunities responsibly between institutions, counterparties and Source-Side relationships.</p>
      <p>The Authorized Representation Program provides a clear and durable structure through which commercial contribution is recognized, relationships are attributed, responsibilities are established and opportunities are developed.</p>
      <p>Participation may take different forms according to individual experience, relationships, capabilities and commercial alignment.</p>
      <p>Where formal representation is appropriate, the relationship is established through written instruments defining the participant's position, authority and applicable scope.</p>
    </>
  ) },
  { id: "appointment", title: "Appointment, Authority & Identity", byline: "Authority is written.", body: (
    <>
      <h3>Appointment</h3>
      <p>A formal appointment establishes the position from which an individual participates within the Program.</p>
      <p>Appointment Classes may include:</p>
      <ul>{appointmentClasses.map(name => <li key={name}>{name}</li>)}</ul>
      <p>Each serves a distinct commercial purpose, with its scope established through the applicable Agreement and Appointment Instrument.</p>
      <h3>Authority</h3>
      <p>Authority is written, limited and specific.</p>
      <ReferenceTable caption="Authority reference" firstColumn="Authority" secondColumn="General Purpose" rows={authorities} />
      <p>These categories are not ranks. One form of authority does not imply another.</p>
      <h3>Representative Identity</h3>
      <p>An appointed individual may identify only the position, title and authority actually granted.</p>
      <p>External market terminology does not substitute for formal appointment. French-Ward's corporate, institutional, custodial, reseller and Source-Side capacities remain distinct from those of its Representatives.</p>
    </>
  ) },
  { id: "passage", title: "Commercial Passage", byline: "Relationships are attributed. Transactions are assigned.", body: (
    <>
      <p>The Program distinguishes four complementary dimensions of commercial participation.</p>
      <h3>Relationship Attribution</h3>
      <p>Recognizes those who introduce, develop or materially contribute to a commercial relationship or opportunity.</p>
      <p>Contribution and commercial lineage may be preserved without treating the relationship itself as property.</p>
      <h3>Transaction Assignment</h3>
      <p>Establishes an individual's role, scope, responsibilities and applicable authority within a particular transaction or transaction family.</p>
      <h3>Economic Participation</h3>
      <p>Establishes an authorized financial interest through a written arrangement defining the beneficiary, calculation basis, earning event and applicable payment conditions.</p>
      <h3>Source-Side Passage</h3>
      <p>Establishes the appropriate process for engagement with French-Ward Source-Side Parties, respecting their relationships, protocols, obligations and institutional dignity.</p>
      <p>Each dimension is governed through its applicable instruments and processes. Recognition in one does not independently establish participation or entitlement in another.</p>
    </>
  ) },
  { id: "standing", title: "Responsibility & Standing", byline: "Responsibility is carried. Standing is recorded.", body: (
    <>
      <h3>Responsibility</h3>
      <p>Representation carries responsibility for what is entrusted to one's care: people, relationships, documents, institutions and commercial positions.</p>
      <p>Representatives are expected to communicate accurately, preserve commercial integrity, remain within written authority, disclose material conflicts and respect applicable legal, compliance and Source-Side requirements.</p>
      <h3>Clarification Before Action</h3>
      <p>Where material uncertainty arises, clarification precedes action.</p>
      <p>Concerns may be raised internally and in good faith. Until resolved, commercial activity remains within the authority and processes already established.</p>
      <h3>Program Standing</h3>
      <p>Standing reflects the current recognized position of a formally admitted participant.</p>
      <ReferenceTable caption="Program Standing" firstColumn="Standing" secondColumn="Description" rows={standings} />
      <p>Standing is neither a rank nor an independent grant of commercial authority.</p>
    </>
  ) },
  { id: "entry", title: "Program Entry", byline: "Clarity precedes action. Formal grant precedes participation.", body: (
    <>
      <p>The representative relationship develops through a deliberate process of mutual recognition, consideration and formalization.</p>
      <ReferenceTable caption="Program Pathway" firstColumn="Stage" secondColumn="Purpose"
        rows={pathway.map(([stage, purpose], index) => [String(index + 1).padStart(2, "0") + " · " + stage, purpose])} />
      <p>Each stage is distinct. Progression remains subject to mutual consideration, applicable requirements and French-Ward approval.</p>
      <h3>An Invitation to Participate</h3>
      <p>We recognize that meaningful commercial relationships develop through mutual understanding, complementary capacities and a shared commitment to responsible participation.</p>
      <p>Where our respective intentions align, French-Ward welcomes the opportunity to explore what we may establish together.</p>
      <h3>Status of This Orientation</h3>
      <p>This publication is issued by French-Ward, Inc. for informational and deliberative purposes.</p>
      <p>Receipt, review or expression of interest does not establish an appointment, mandate, authority, Program Standing, Relationship Attribution, transaction participation, exclusivity, Source-Side access or economic entitlement.</p>
      <p>Formal participation remains subject to review, approval and the applicable written instruments.</p>
      <p>Issued by French-Ward, Inc.</p>
      <p>Authorized Representation Program</p>
    </>
  ) },
];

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
              <h2 id="program-pathway-heading">Pathway</h2>
              <ol>
                {pathway.map(([stage], index) => (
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
              <h1>Authorized Representation Program Orientation</h1>
              <div className={styles.editionMeta}>
                <p><span>FWI-26-RP-PO</span> <span>Edition 01</span></p>
                <p>Pre-Appointment · Informational · Non-Binding</p>
              </div>
              <h2 className={styles.recognition}>Before representation, there is recognition.</h2>
              <p className={styles.boundary}>Commercial relationships begin with people, shared intentions and the recognition of complementary capacities.</p>
              <p className={styles.boundary}>The Authorized Representation Program provides a structured environment through which individuals may develop commercial relationships with French-Ward, contribute to opportunities and, where mutual alignment exists, establish a formal representative relationship.</p>
              <p className={styles.boundary}>This Orientation introduces the principles upon which that relationship is founded.</p>
              {publicationHref && <a className={styles.publication} href={publicationHref}>
                <span className={styles.pdfBadge} aria-hidden="true">PDF</span>
                <span>Open supporting PDF</span>
                <span aria-hidden="true">→</span>
              </a>}
            </div>
            <div className={styles.sections}>
            {sections.map(section => (
              <section id={section.id} key={section.id} aria-labelledby={section.id + "-title"}>
                <h2 id={section.id + "-title"}>{section.title}</h2>
                <p className={styles.byline}>{section.byline}</p>
                {section.body}
              </section>
            ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
