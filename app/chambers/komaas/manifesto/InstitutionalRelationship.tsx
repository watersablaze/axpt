"use client";
import { useState } from "react";
import type { InstitutionalRelationshipProjectionInput } from "@/domains/institutions/french-ward/commercial/loe/institutionalRelationshipProjection";
import styles from './InstitutionalRelationship.module.css';

export type CapabilityStanding = 'dormant' | 'qualification' | 'activated';
export type InstitutionalRelationshipProperties =
  InstitutionalRelationshipProjectionInput;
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
function CommercialPathway() {
  const [stage,setStage]=useState(0);
  const stages=[
['Present your resources','Present your minerals, availability and commercial intentions.'],
['Establish commercial readiness','Establish your documentation, supply capacity and commercial readiness.'],
['Cultivate commercial alignment','Develop suitable commercial relationships with the support of our network.'],
['Prepare your Commercial Chamber','Establish the agreements, responsibilities and authorizations for your undertaking.'],
['Advance into trade','Conduct qualified and authorized trade through your Commercial Chamber.']
];
  const labels=["Resources","Readiness","Alignment","Preparation","Trade"];
  return <section aria-label="Commercial pathway guidance"><p><strong>Select each numbered stage</strong> to understand the pathway to trade.</p><div className={styles.pathRail}>{labels.map((label,i)=><button key={label} type="button" aria-pressed={stage===i} onClick={()=>setStage(i)}><span>{String(i+1).padStart(2,"0")}</span>{label}</button>)}</div><div className={styles.pathDetail} aria-live="polite"><strong>{String(stage+1).padStart(2,"0")} · {stages[stage][0]}</strong><p>{stages[stage][1]}</p><div className={styles.pathActions}><button type="button" disabled={stage===0} onClick={()=>setStage(stage-1)}>Previous stage</button><button type="button" disabled={stage===4} onClick={()=>setStage(stage+1)}>Next stage →</button></div></div></section>;
}
export function InstitutionalRelationship({ properties: p, specimen = false }: { properties: InstitutionalRelationshipProperties; specimen?: boolean }) {
  const [view, setView] = useState("Overview");
  const views = ["Overview", "Institutional standing", "Expressions & records", "Correspondence", "Commercial preparation", "Commercial Chamber"];
  return <section className={styles.root} aria-label="Living Institutional Relationship">
    <header className={styles.header}><small>AXPT · Komaas · French-Ward</small><h1>Living Institutional Relationship</h1></header>
    {specimen && <p className={styles.notice}>Synthetic experiential specimen — no operational authorization.</p>}
    <div className={styles.workspace}><aside className={styles.sidebar}><p className={styles.eyebrow}>Your institution</p><h2>{p.institution}</h2><nav aria-label="Relationship navigation">{views.map(v => <button key={v} type="button" aria-current={view === v ? "page" : undefined} onClick={() => setView(v)}>{v}</button>)}</nav><p className={styles.eyebrow}>Current representative</p><p>{p.representative?.name ?? "Not confirmed"}</p></aside>
    <main className={styles.main}><p className={styles.eyebrow}>Living institutional relationship</p><h2>{view === "Overview" ? "Your institutional home" : view}</h2>
    {view === "Overview" && <><p>Continuing coordination through Komaas and French-Ward.</p><div className={styles.recognition}><p className={styles.eyebrow}>Foundational recognition</p><strong>{p.foundationalRecognition ? `${p.foundationalRecognition.acknowledged} / 9` : "Not supplied"}</strong><p>{p.foundationalRecognition?.edition}</p></div><div className={styles.overview}><div><h3>Relationship activity</h3>{p.expressions === null ? <p>Authoritative Expression history not supplied.</p> : p.expressions.length ? p.expressions.map(e => <p key={e.reference}>{e.reference} · {e.standing}</p>) : <p>No Expression records in the supplied history.</p>}<h3>Institutional standing</h3><p>{p.membershipStanding ?? "Not confirmed"}</p><p>Institutional qualification is a separate determination.</p><p>{p.institutionalQualification ?? "Institutional qualification not confirmed in this presentation."}</p></div><div><ConditionalCapability standing={p.chamberStanding}/><h3>Commercial Coordination Chamber</h3><button type="button" onClick={() => setView("Commercial Chamber")}>Explore Chamber orientation</button></div></div></>}
{view === "Institutional standing" && <section className={styles.panel}><p className={styles.eyebrow}>Institutional recognition</p><h2>{p.institution}</h2><p>Membership standing: {p.membershipStanding ?? 'Not established in this presentation'}</p><p>{p.representative ? `${p.representative.name} · ${p.representative.capacity}` : 'Current representative authority not confirmed in this presentation.'}</p>
    <h3>Institutional qualification</h3><p>{p.institutionalQualification ?? "Institutional qualification not confirmed in this presentation."}</p><h3>Foundational participation</h3><p>{p.foundationalRecognition ? `${p.foundationalRecognition.acknowledged} / 9 · ${p.foundationalRecognition.edition}` : 'Authoritative recognition not supplied.'}</p></section>}
{view === "Commercial Chamber" && <section className={styles.panel}><p className={styles.eyebrow}>Continuing institutional development</p><ConditionalCapability standing={p.chamberStanding}/><h2>Your Commercial Coordination Chamber</h2><h3>From your resources to responsible trade.</h3><p>Your institution retains its own identity, agency and commercial interests. Through our network, you can develop commercial relationships and advance your resources toward responsible trade.</p><CommercialPathway/><p>Your pathway to trade, not a record of your current progress.</p><p>Orientation does not confer operational access.</p><details><summary>Conditions for Chamber activation</summary><div className={styles.equation}><span>Commercial convergence</span><b>+</b><span>Commercial qualification</span><b>+</b><span>Established authority</span></div><p className={styles.result}>= Authorized activation</p><p>Activation remains subject to the applicable institutional determination. These conditions do not confer automatic authority.</p></details></section>}
{view === "Expressions & records" && <section className={styles.panel}><h2>Documentary history</h2>{p.expressions === null ? <p>Authoritative Expression history not supplied.</p> : p.expressions.length ? <ul>{p.expressions.map(e => <li key={e.reference}>{e.reference} · {e.standing} · Submitted by {e.submittedBy}</li>)}</ul> : <p>No Expression records in the supplied history.</p>}</section>}
{view === "Correspondence" && <section className={styles.panel}><h2>Continuing correspondence</h2>{p.correspondence === null ? <p>Authorized correspondence not supplied.</p> : p.correspondence.length ? <ul>{p.correspondence.map((s,i)=><li key={i}>{s}</li>)}</ul> : <p>No correspondence supplied.</p>}</section>}
{view === "Commercial preparation" && <section className={styles.panel}><h2>Commercial preparation</h2>{p.commercialPreparation === null ? <p>Authorized preparation information not supplied.</p> : p.commercialPreparation.length ? <ul>{p.commercialPreparation.map((s,i)=><li key={i}>{s}</li>)}</ul> : <p>No preparation records supplied.</p>}</section>}
    </main></div></section>;
}
