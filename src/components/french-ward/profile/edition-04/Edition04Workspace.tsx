"use client";

import { useRef, useState, type ReactNode } from "react";
import styles from "./edition04.module.css";

type DomainPanel = {
  id: string;
  title: string;
  documents: ReactNode;
  subjects: readonly { id: string; title: string; content: ReactNode; documents: ReactNode }[];
};

export default function Edition04Workspace({ domains, desk, reference }: {
  domains: readonly DomainPanel[];
  desk: ReactNode;
  reference: string;
}) {
  const [domainId, setDomainId] = useState("ethos");
  const [index, setIndex] = useState(0);
  const [orientation, setOrientation] = useState(0);
  const [motion, setMotion] = useState(true);
  const [subjectMenu, setSubjectMenu] = useState(false);
  const subjectTrigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const signal = useRef<HTMLDetailsElement>(null);
  const domain = domains.find(item => item.id === domainId) ?? domains[0];
  const subject = domain.subjects[index];

  function focusPanel() {
    requestAnimationFrame(() => panel.current?.focus());
  }

  function examine(id: string) {
    setSubjectMenu(false);
    setDomainId(id);
    setIndex(0);
    focusPanel();
  }

  function move(index: number) {
    setIndex(index);
    setSubjectMenu(false);
    subjectTrigger.current?.focus();
  }

  return <div className={styles.workspace} data-motion={motion}>
    <a className={styles.skip} href="#profile-examination">Skip to institutional domains</a>
    <header className={styles.masthead}>
      <div><strong>FRENCH-WARD</strong><small>INSTITUTIONAL PROFILE · EDITION 04</small></div>
      <nav aria-label="Quick access">
        <a href="#edition04-source">Source</a>
        <button type="button" onClick={() => examine("desk")}>Documents</button>
      </nav>
    </header>
    <main>
      <div className={styles.horizon}>
        <section className={styles.arrival} aria-labelledby="edition04-title">
          <div className={styles.hero}>
            <p className={styles.eyebrow}>International Trade &amp; Commercial Operations</p>
            <h1 id="edition04-title">Custodianship &amp; the Passage of Wealth</h1>
            <p>French-Ward cultivates the relationships, infrastructure and commercial pathways through which wealth may pass with integrity and direction.</p>
            <aside className={styles.inscription}>
              <small>Our commitment</small><strong>Honor the authority of the source.</strong><span>Premise &amp; Ethos</span>
            </aside>
            <div className={styles.actions}>
              <a href="#edition04-source">Explore Source Authority ↓</a>
              <button type="button" onClick={() => examine("ethos")}>Premise &amp; Ethos</button>
            </div>
          </div>
          <nav className={styles.orientation} aria-label="Institutional orientation">
            <p className={styles.eyebrow}>Institutional orientation</p>
            <div className={styles.orientationChoices} role="group" aria-label="Orientation selections">
              {["Standing", "Relationships", "Records"].map((label, number) => (
                <button key={label} type="button" aria-pressed={orientation === number}
                  onClick={() => setOrientation(number)}>0{number + 1} · {label}</button>
              ))}
            </div>
            <div className={styles.orientationPanel} aria-live="polite">
              {orientation === 0 && <>
                <small>Institutional identity</small>
                <strong>French-Ward, Inc.</strong>
                <span>Florida · United States<br />International Trade &amp; Commercial Operations<br />Registration P24000056039</span>
                <button type="button" onClick={() => examine("verification")}>Examine institutional identity →</button>
              </>}
              {orientation === 1 && <>
                <small>Institutional relationships</small>
                <strong>Origin &amp; Cooperation</strong>
                <span>Coopérative de Bafoula · Mali<br />Komaas Network · Southern Africa</span>
                <button type="button" onClick={() => examine("relations")}>Examine commercial relations →</button>
              </>}
              {orientation === 2 && <>
                <small>Institutional records</small>
                <strong>Document Desk</strong>
                <span>Governing instruments</span>
                <button type="button" onClick={() => examine("desk")}>Enter Document Desk →</button>
              </>}
            </div>
          </nav>
        </section>
        <section id="edition04-source" className={styles.signal} aria-label="Authority Signal">
          <details ref={signal} onKeyDown={event => {
            if (event.key !== "Escape" || !signal.current?.open) return;
            signal.current.open = false;
            signal.current.querySelector("summary")?.focus();
          }}>
            <summary>
              <span className={styles.eyebrow}>Source Authority</span>
              <strong>The source remains the source.</strong>
              <span className={styles.openSignal}>Open declaration +</span>
              <span className={styles.closeSignal}>Close declaration ×</span>
            </summary>
            <div className={styles.declaration}>
              <p>In a commercial landscape often removed from the point of origin, French-Ward stands through direct institutional relationships and entrusted representation.</p>
              <p>The passage of commerce does not diminish the authority from which it originates.</p>
              <div className={styles.actions}>
                <button type="button" onClick={() => examine("presence")}>See it in practice →</button>
                <button type="button" onClick={() => examine("source")}>Examine our standing →</button>
              </div>
            </div>
          </details>
          <button className={styles.motion} type="button" aria-pressed={!motion} onClick={() => setMotion(!motion)}>
            {motion ? "Stop motion" : "Resume motion"}
          </button>
        </section>
      </div>
      <div className={styles.examination} id="profile-examination">
        <nav className={styles.mobileDomains} aria-label="Mobile institutional domains">
          <label htmlFor="edition04-mobile-domain">Institutional domains</label>
          <div>
            <i aria-hidden="true" className={styles.layers}><span /></i>
            <select id="edition04-mobile-domain" value={domain.id} onChange={event => examine(event.target.value)}>
              {domains.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </div>
        </nav>
        <nav className={styles.domains} aria-label="Institutional domains">
          <p className={styles.eyebrow}>Institutional domains</p>
          {domains.map(item => <button key={item.id} type="button" aria-pressed={domain.id === item.id}
            onClick={() => examine(item.id)}>{item.title}</button>)}
        </nav>
        <section className={styles.panel} ref={panel} tabIndex={-1} aria-labelledby="edition04-domain">
          <h2 id="edition04-domain">{domain.title}</h2>
          {subject ? <>
            <div className={styles.subjects} role="group" aria-label="Subject navigation" onKeyDown={event => {
              if (event.key !== "Escape" || !subjectMenu) return;
              setSubjectMenu(false);
              subjectTrigger.current?.focus();
            }}>
              <div className={styles.subjectPosition}>Subject <span>{index + 1} / {domain.subjects.length}</span></div>
              <div className={styles.subjectTrack}>
                <button type="button" disabled={index === 0} onClick={() => move(index - 1)} aria-label="Previous subject">‹</button>
                <button type="button" ref={subjectTrigger} className={styles.subjectTrigger}
                  aria-expanded={subjectMenu} aria-controls="edition04-subject-choices"
                  onClick={() => setSubjectMenu(open => !open)}>{subject.title} <span aria-hidden="true">⌄</span></button>
                <button type="button" disabled={index === domain.subjects.length - 1} onClick={() => move(index + 1)} aria-label="Next subject">›</button>
              </div>
              <div id="edition04-subject-choices" className={styles.subjectMenu} hidden={!subjectMenu}>
                {domain.subjects.map((item, number) => (
                  <button key={item.id} type="button" aria-pressed={index === number}
                    onClick={() => move(number)}>{item.title}</button>
                ))}
              </div>
            </div>
            <span className={styles.status} role="status">{subject.title}, subject {index + 1} of {domain.subjects.length}</span>
            <div className={styles.subjectExamination}>
              <div className={styles.desktopSubjectIndex} role="group" aria-label="Subject index">
                {domain.subjects.map((item, number) => (
                  <button key={item.id} type="button" aria-pressed={index === number}
                    aria-controls="edition04-subject-reading" onClick={() => setIndex(number)}>
                    <span aria-hidden="true">{String(number + 1).padStart(2, "0")}</span>
                    {item.title}
                  </button>
                ))}
              </div>
              <article key={subject.id} id="edition04-subject-reading" className={styles.subject} aria-label={subject.title}>
                {subject.content}
                {subject.documents}
              </article>
            </div>
            {domain.documents}
            {domain.id === "ethos" && <p className={styles.closing}>Regenerate · Reclaim · Restore</p>}
            {domain.id === "relations" && <div className={styles.closing}>
              <small>Institutional Continuity</small>
              <p>Distinct origins. Enduring relationships.</p>
            </div>}
            {domain.id === "leadership" && <div className={styles.closing}>
              <small>Unified Direction</small>
              <p>Distinct responsibilities. Unified purpose.</p>
            </div>}
            {domain.id === "source" && <div className={styles.closing}>
              <small>Institutional continuity</small>
              <button type="button" onClick={() => examine("relations")}>Commercial Relations <span>Authority expressed through relationships →</span></button>
              <button type="button" onClick={() => examine("presence")}>Commercial Presence <span>Responsibility expressed through practice →</span></button>
            </div>}
          </> : <>
            <p>Examine institutional instruments and publications made available according to your established authorization.</p>
            <p>Each record retains its own identity, provenance and publication edition.</p>
            {desk}
            <button type="button" onClick={() => examine("presence")}>Return to Commercial Presence →</button>
          </>}
        </section>
      </div>
    </main>
    <footer className={styles.colophon}>
      <div>French-Ward, Inc. · Prospective Edition 04<small>{reference}</small></div>
      <div>Institutional architecture &amp; composition<small>Realized through AXPT</small></div>
      <span>MÎXCS</span>
    </footer>
  </div>;
}
