import styles from './InstitutionalRelationship.module.css';

export type CapabilityStanding = 'dormant' | 'qualification' | 'activated';
export type InstitutionalRelationshipProperties = {
  institution: string;
  membershipStanding: string | null;
  institutionalQualification: string | null;
  representative: { name: string; capacity: string } | null;
  foundationalRecognition: { edition: string; acknowledged: number } | null;
  expressions: readonly { reference: string; standing: string; submittedBy: string }[] | null;
  correspondence: readonly string[] | null;
  commercialPreparation: readonly string[] | null;
  chamberStanding: CapabilityStanding | null;
};
const labels = { dormant: 'Dormant', qualification: 'In qualification', activated: 'Activated' } as const;
export function ConditionalCapability({ standing }: { standing: CapabilityStanding | null }) {
  return <div className={styles.capability} data-standing={standing ?? 'unconfirmed'}>
    <svg viewBox="0 0 340 180" aria-hidden="true" className={styles.art}>
      <g fill="none" stroke="currentColor" strokeWidth="1.2"><circle cx="170" cy="89" r="68" opacity=".25"/><path d="M20 158H320 M40 150H300 M60 142H280 M55 142V78L170 32L285 78V142 M84 142V85L170 50L256 85V142 M111 142V89 M140 142V89 M200 142V89 M229 142V89 M151 142V105Q170 84 189 105V142 M170 105V142"/><ellipse cx="170" cy="9" rx="5" ry="6"/><path d="M170 15V28 M162 20H178"/></g>
      <circle cx="170" cy="119" r="19" fill="#f0ece3" stroke="currentColor"/>
      {standing === 'qualification' ? <path d="M163 109H177L174 114L166 124L163 129H177L174 124L166 114Z" fill="none" stroke="currentColor"/> : <g><rect x="161" y="118" width="18" height="13" rx="2" fill="currentColor"/><path d={standing === 'activated' ? 'M164 118V112A6 6 0 0 1 176 112' : 'M164 118V112A6 6 0 0 1 176 112V118'} fill="none" stroke="currentColor" strokeWidth="2"/></g>}
    </svg>
    <p className={styles.eyebrow}>{standing === null ? 'Activation standing not confirmed' : labels[standing]}</p>
  </div>;
}
export function InstitutionalRelationship({ properties: p, specimen = false }: { properties: InstitutionalRelationshipProperties; specimen?: boolean }) {
  return <section className={styles.root} aria-label="Living Institutional Relationship">
    <header className={styles.header}><small>AXPT · Komaas · French-Ward</small><h1>Living Institutional Relationship</h1></header>
    {specimen && <p className={styles.notice}>Synthetic experiential specimen — no operational authorization.</p>}
    <section className={styles.panel}><p className={styles.eyebrow}>Institutional recognition</p><h2>{p.institution}</h2><p>Membership standing: {p.membershipStanding ?? 'Not established in this presentation'}</p><p>{p.representative ? `${p.representative.name} · ${p.representative.capacity}` : 'Current representative authority not confirmed in this presentation.'}</p>
    <h3>Institutional qualification</h3>
    <p>{p.institutionalQualification ?? 'Institutional qualification not confirmed in this presentation.'}</p>
    <h3>Foundational participation</h3><p>{p.foundationalRecognition ? `${p.foundationalRecognition.acknowledged} / 9 · ${p.foundationalRecognition.edition}` : 'Authoritative recognition not supplied.'}</p></section>
    <section className={styles.panel}><p className={styles.eyebrow}>Continuing institutional development</p><ConditionalCapability standing={p.chamberStanding}/><h2>Your Commercial Coordination Chamber</h2><p>As our institutional relationship develops, substantive opportunities may emerge through continuing correspondence, commercial coordination and engagement with legitimate counterparts.</p><p>This orientation introduces a dedicated environment for qualified and authorized commercial undertakings. Orientation does not confer operational access.</p><div className={styles.equation}><span>Commercial convergence</span><b>+</b><span>Commercial qualification</span><b>+</b><span>Established authority</span></div><p className={styles.result}>= Authorized activation</p><p>Activation remains subject to the applicable institutional determination. These conditions do not confer automatic authority.</p></section>
    <section className={styles.panel}><h2>Documentary history</h2>{p.expressions === null
      ? <p>Authoritative Expression history not supplied.</p>
      : p.expressions.length ? <ul>{p.expressions.map(e => <li key={e.reference}>{e.reference} · {e.standing} · Submitted by {e.submittedBy}</li>)}</ul> : <p>No Expression records in the supplied history.</p>}</section>
    <section className={styles.panel}><h2>Continuing correspondence</h2>{p.correspondence === null ? <p>Authorized correspondence not supplied.</p> : p.correspondence.length ? <ul>{p.correspondence.map((s,i)=><li key={i}>{s}</li>)}</ul> : <p>No correspondence supplied.</p>}</section>
    <section className={styles.panel}><h2>Commercial preparation</h2>{p.commercialPreparation === null ? <p>Authorized preparation information not supplied.</p> : p.commercialPreparation.length ? <ul>{p.commercialPreparation.map((s,i)=><li key={i}>{s}</li>)}</ul> : <p>No preparation records supplied.</p>}</section>
  </section>;
}
