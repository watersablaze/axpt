"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./ProfileWorkspace.module.css";

type ProfileModule = { id: string; label: string; content: ReactNode };

export default function ProfileWorkspace({ identity, reference, edition, description, classification, about, coordinates, modules, attribution }: {
  identity: string;
  reference: string;
  edition: number;
  description: string;
  classification: string;
  about: string;
  coordinates: ReactNode;
  modules: readonly ProfileModule[];
  attribution: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const firstModule = modules[0].id;
  const [selected, setSelected] = useState(firstModule);
  const pendingFocus = useRef<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function readLocation() {
      const id = window.location.hash.slice(1);
      setSelected(modules.some(module => module.id === id) ? id : firstModule);
    }
    readLocation();
    window.addEventListener("hashchange", readLocation);
    window.addEventListener("popstate", readLocation);
    return () => {
      window.removeEventListener("hashchange", readLocation);
      window.removeEventListener("popstate", readLocation);
    };
  }, [firstModule, modules]);

  useEffect(() => {
    if (!pendingFocus.current) return;
    const pane = document.getElementById("fw-module-" + pendingFocus.current);
    const target = pane?.querySelector("h2") ?? pane;
    pendingFocus.current = null;
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }, [selected, expanded]);

  function select(id: string) {
    if (!expanded && selected === id) return;
    if (window.location.hash !== "#" + id) window.history.pushState(null, "", "#" + id);
    pendingFocus.current = id;
    setSelected(id);
    setExpanded(false);
  }

  return (
    <div className={styles.workspace} data-expanded={expanded} onKeyDown={event => {
      if (event.key === "Escape" && expanded && !event.defaultPrevented) {
        setExpanded(false);
        toggle.current?.focus();
        event.preventDefault();
      }
    }}>
      <header className={styles.masthead}>
        <div className={styles.mastheadInner}>
          <div className={styles.record}>
            <span className={styles.wordmark}>{identity}</span>
            <span className={styles.edition}>{reference} · Edition {String(edition).padStart(2, "0")}</span>
          </div>
          <button ref={toggle} type="button" aria-pressed={expanded} onClick={() => {
            if (!expanded) pendingFocus.current = selected;
            setExpanded(value => !value);
          }}>
            {expanded ? "Return to modules" : "Expanded reading"}
          </button>
        </div>
      </header>

      <div className={styles.frame}>
        <section className={styles.arrival} aria-labelledby="fw-workspace-title">
          <div>
            <p className={styles.classification}>{classification}</p>
            <h1 id="fw-workspace-title">Custodianship &amp; Ethical Commercialization</h1>
            <p className={styles.introduction}>{description}</p>
            <p className={styles.about}>{about}</p>
          </div>
          <details className={styles.register}>
            <summary>Corporate &amp; Commercial Coordinates</summary>
            {coordinates}
          </details>
        </section>

        <section className={styles.source} aria-labelledby="fw-workspace-source">
          <h2 id="fw-workspace-source">Source Authority</h2>
          <p>Source · Stewardship · Commercial passage</p>
        </section>

        <div className={styles.layout}>
          {!expanded && (
            <nav className={styles.navigation} aria-label="Profile modules">
              <div className={styles.moduleList}>
                {modules.map(({id, label}) => (
                  <button key={id} type="button" aria-pressed={selected === id}
                    aria-controls={"fw-module-" + id} onClick={() => select(id)}>
                    {label}
                  </button>
                ))}
              </div>
              <label className={styles.moduleSelect}>
                <span>Profile section</span>
                <select value={selected} onChange={event => select(event.target.value)}>
                  {modules.map(({id, label}) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
            </nav>
          )}
          <article aria-label="Institutional profile reading space" className={styles.reader}>
            {modules.map(({id, label, content}) => (
              <section key={id} id={"fw-module-" + id} aria-label={label}
                data-module={id} className={styles.module} hidden={!expanded && selected !== id}>
                {content}
              </section>
            ))}
          </article>
        </div>

        <footer className={styles.footer}>
          {attribution}
          <nav aria-label="French-Ward links">
            <a href="mailto:french-ward@axpt.io">Institutional correspondence</a>
            <a href="/french-ward">Corporate home</a>
            <a href="/french-ward/transaction-intake">Commercial intake</a>
          </nav>
        </footer>
      </div>
    </div>
  );
}
