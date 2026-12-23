"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LivingPillars } from "./ReceptionPresentation";
import styles from "./manifesto-scroll.module.css";

type Section = { title: string; subtitle?: string; content: ReactNode };
type Movement = Section & { principles: readonly Section[] };
type Edition = {
  title: string;
  subtitle?: string;
  introduction?: ReactNode;
  origin: Section;
  preamble: Section;
  movements: readonly [Movement, Movement];
  commitment: Section;
  standing: Section;
};


export default function ManifestoScroll({ edition, draftKey, confirm, welcome }: {
  edition: Edition;
  welcome?: { institution: string; representative: string };
  /** Opaque key from the server, scoped to recipient, reception and edition digest. */
  draftKey?: string;
  confirm?: (data: FormData) => Promise<void>;
}) {
  const [draft, setDraft] = useState<{ key: string; checked: number[] }>();
  const completeEdition = edition.movements.reduce((count, movement) => count + movement.principles.length, 0) === 9;
  const recipient = Boolean(confirm && draftKey && completeEdition);
  const checked = recipient && draft?.key === draftKey ? draft?.checked ?? [] : [];

  const [activeSection, setActiveSection] = useState("");
  const [readingProgress, setReadingProgress] = useState(0);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const scroll = useRef<HTMLElement>(null);
  const navigationToggle = useRef<HTMLButtonElement>(null);
  const [resume, setResume] = useState<{ id: string; offset: number } | null>(null);
  const sections = useMemo(() => [
    { id: "origin", title: edition.origin.title },
    { id: "preamble", title: edition.preamble.title },
    ...edition.movements.flatMap((movement, movementIndex) => [
      { id: `movement-${movementIndex + 1}`, title: movement.title },
      ...movement.principles.map((principle, index) => ({
        id: `principle-${index + 1 + (movementIndex ? edition.movements[0].principles.length : 0)}`,
        title: principle.title,
        nested: true,
      })),
    ]),
    { id: "living-commitment", title: edition.commitment.title },
    { id: "our-standing", title: edition.standing.title },
  ], [edition]);
  const readingKey = `ecn-manifesto-reading:${draftKey ?? "edition-01-admin-preview"}`;

  useEffect(() => {
    const article = scroll.current;
    if (!article) return;
    const anchors = Array.from(article.querySelectorAll<HTMLElement>("[data-reading-anchor]"));
    const reverseAnchors = [...anchors].reverse();
    const readingLine = () => window.innerHeight * 0.3;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fields = Array.from(article.querySelectorAll<HTMLElement>("[data-living-line]"));
    const arrivals = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!reducedMotion.matches) entry.target.setAttribute("data-arriving", "");
        arrivals.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -22% 0px" });
    anchors.forEach(anchor => arrivals.observe(anchor));
    let frame = 0;
    let measured = false;
    let storageTimer = 0;
    let position: { id: string; offset: number; hash: string } | null = null;

    function savePosition() {
      window.clearTimeout(storageTimer);
      if (!measured) return;
      try {
        if (position) localStorage.setItem(readingKey, JSON.stringify(position));
      } catch { /* Reading remains available without browser storage. */ }
    }

    function update() {
      frame = 0;
      measured = true;
      const line = readingLine();
      const bounds = article!.getBoundingClientRect();
      const progress = Math.round(100 * Math.max(0, Math.min(1,
        -bounds.top / Math.max(1, bounds.height - window.innerHeight))));
      const current = progress === 100 ? anchors.at(-1)
        : reverseAnchors.find(anchor => anchor.getBoundingClientRect().top <= line);
      for (const field of fields) {
        const rect = field.getBoundingClientRect();
        if (reducedMotion.matches) field.style.removeProperty("--drift");
        else if (rect.bottom > 0 && rect.top < window.innerHeight) {
          const drift = (window.innerHeight / 2 - rect.top - rect.height / 2) * 0.045;
          field.style.setProperty("--drift", `${Math.max(-30, Math.min(30, drift))}px`);
        }
      }
      setActiveSection(current?.id ?? "");
      setReadingProgress(progress);
      position = current ? { id: current.id, offset: Math.max(0, line - current.getBoundingClientRect().top), hash: window.location.hash } : null;
      window.clearTimeout(storageTimer);
      storageTimer = window.setTimeout(savePosition, 180);
    }

    function scheduleUpdate() {
      if (!frame) frame = window.requestAnimationFrame(update);
    }

    const restore = window.requestAnimationFrame(() => {
      if (!window.location.hash) {
        try {
          const saved: { id?: string; offset?: number } | null = JSON.parse(localStorage.getItem(readingKey) ?? "null");
          const anchor = anchors.find(element => element.id === saved?.id);
          if (anchor && typeof saved?.offset === "number" && Number.isFinite(saved.offset)) {
            setResume({ id: anchor.id, offset: Math.max(0, Math.min(saved.offset, anchor.getBoundingClientRect().height)) });
          }
        } catch { /* An absent or invalid record leaves the scroll at its current position. */ }
      }
      update();
    });
    reducedMotion.addEventListener("change", scheduleUpdate);
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("pagehide", savePosition);
    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(article);
    return () => {
      window.cancelAnimationFrame(restore);
      window.cancelAnimationFrame(frame);
      savePosition();
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("pagehide", savePosition);
      reducedMotion.removeEventListener("change", scheduleUpdate);
      arrivals.disconnect();
      observer.disconnect();
    };
  }, [readingKey]);

  useEffect(() => {
    if (!recipient || !draftKey) return;
    let restored: number[] = [];
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(draftKey) ?? "[]");
      if (Array.isArray(stored)) {
        restored = [...new Set(stored.filter((value): value is number =>
          Number.isInteger(value) && value >= 0 && value < 9))];
      }
    } catch {
      // Continue without a local draft if browser storage is unavailable.
    }
    setDraft({ key: draftKey, checked: restored });
  }, [draftKey, recipient]);

  function toggle(index: number, selected: boolean) {
    if (!recipient || !draftKey) return;
    const next = selected ? [...checked, index] : checked.filter(value => value !== index);
    setDraft({ key: draftKey, checked: next });
    try { localStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* Optional draft storage. */ }
  }

  function passage(id: string, section: Section, ordinal: string, kind: string, field?: 1 | 2, acknowledgement?: ReactNode) {
    const heading = id.startsWith("principle-")
      ? <h3>{section.title.replace(/^[IVX]+\. /, "")}</h3>
      : <h2>{section.title.replace(/^[IVX]+\. /, "")}</h2>;
    return <section id={id} tabIndex={-1} data-reading-anchor data-living-line={field ? "" : undefined}
      className={`${styles.passage} ${kind}`}>
      {field && <div className={styles.livingLine}><LivingPillars movement acknowledged={checked.map(index => index + 1)} /></div>}
      <div className={styles.chapter}>
        <span className={styles.ordinal} aria-hidden="true">{ordinal}</span>
        {heading}
        {section.subtitle && <p className={styles.subtitle}>{section.subtitle}</p>}
      </div>
      <div className={styles.prose}>{section.content}{acknowledgement}</div>
    </section>;
  }

  const activeTitle = sections.find(section => section.id === activeSection)?.title ?? "Opening";
  return (
    <article className={styles.scroll} ref={scroll}>
      <div className={styles.bar} onKeyDown={event => {
        if (event.key === "Escape" && navigationOpen) {
          setNavigationOpen(false);
          navigationToggle.current?.focus();
        }
      }}>
        <strong>ECO—NOMMO / 01</strong>
        <span className={styles.where}>{activeTitle}</span>
        <button type="button" ref={navigationToggle} aria-expanded={navigationOpen} aria-controls="manifesto-contents"
          onClick={() => setNavigationOpen(open => !open)}>Index</button>
        <progress className={styles.track} aria-label="Reading position" value={readingProgress} max={100} />
        <nav id="manifesto-contents" aria-label="Manifesto contents" hidden={!navigationOpen} className={styles.index}>
          {sections.map(section => <a key={section.id} href={`#${section.id}`}
            aria-current={activeSection === section.id ? "location" : undefined}
            onClick={() => setNavigationOpen(false)}>{section.title}</a>)}
        </nav>
      </div>
      {resume && <div className={styles.resume}>Resume your previous reading position?
        <button type="button" onClick={() => {
          const anchor = document.getElementById(resume.id);
          if (anchor) {
            anchor.focus({ preventScroll: true });
            window.scrollBy({ top: anchor.getBoundingClientRect().top + resume.offset - window.innerHeight * 0.3 });
          }
          setResume(null);
        }}>Resume</button>
      </div>}
      {recipient && welcome && <section className={styles.networkWelcome} aria-labelledby="network-welcome-title">
        <p className={styles.eyebrow}>Komaas · French-Ward / Institutional reception</p>
        <h2 id="network-welcome-title">Welcome to the Network.</h2>
        <p><strong>{welcome.institution}</strong><br />{welcome.representative}</p>
        <p>Your institution is received into a framework for responsible commercialization and continuing institutional coordination.</p>
        <ol><li><strong>Foundation.</strong> Receive and acknowledge our shared principles.</li><li><strong>Expression.</strong> Present your mineral resources, supply capabilities and commercial intentions.</li><li><strong>Coordination.</strong> Your particulars are reviewed individually to establish appropriate next steps.</li></ol>
        <p>Participation does not guarantee a purchase, financing or commercial agreement.</p>
        <a href="#manifesto-cover">Receive the Foundational Manifesto</a>
      </section>}
      <header id="manifesto-cover" className={styles.hero} data-living-line>
        <div className={styles.livingLine}><LivingPillars acknowledged={checked.map(index => index + 1)} /></div>
        {welcome && <p className={styles.welcomeIdentity}>Prepared for <strong>{welcome.representative}</strong><br />{welcome.institution}</p>}
        <p className={styles.eyebrow}>Edition 01{!recipient && " · Administrator review"}</p>
        <h1 aria-label={edition.title}>{edition.title}</h1>
        {edition.subtitle && <h2>{edition.subtitle}</h2>}
        <div className={styles.declaration}>{edition.introduction}</div>
        <a href="#origin">Begin reading <span aria-hidden="true">↓</span></a>
      </header>
      <form className={styles.manuscript} action={recipient ? confirm : undefined}>
        {passage("origin", edition.origin, "01", styles.foundation)}
        {passage("preamble", edition.preamble, "02", styles.foundation)}
        {edition.movements.map((movement, movementIndex) => (
          <Fragment key={movementIndex}>
            {passage(`movement-${movementIndex + 1}`, movement, movementIndex ? "08" : "03",
              `${styles.movement} ${movementIndex ? styles.second : ""}`, movementIndex ? 2 : 1)}
            {movement.principles.map((principle, index) => {
              const ordinal = index + (movementIndex ? edition.movements[0].principles.length : 0);
              return <Fragment key={ordinal}>
                {passage(`principle-${ordinal + 1}`, principle, principle.title.split(".")[0],
                  `${styles.principle} ${movementIndex ? styles.second : ""}`, undefined,
                  recipient && <label className={styles.acknowledgement}>
                    <input type="checkbox" name="principle" value={ordinal + 1} checked={checked.includes(ordinal)}
                      onChange={event => toggle(ordinal, event.currentTarget.checked)} />
                    <span><strong>{checked.includes(ordinal) ? "Acknowledged" : "Acknowledge this principle"}</strong>
                    <span>{principle.title}</span></span>
                  </label>)}
              </Fragment>;
            })}
          </Fragment>
        ))}
        {passage("living-commitment", edition.commitment, "14", styles.closing)}
        {passage("our-standing", edition.standing, "15", styles.closing)}
        {recipient && <section className={styles.confirm}>
          <div className={styles.completion}>
            <div className={styles.completionPillars}><LivingPillars acknowledged={checked.map(index => index + 1)} /></div>
            <h2>{checked.length === 9 ? "Your acknowledgements are complete" : "Foundational acknowledgement"}</h2>
            <p role="status"><strong>{String(checked.length).padStart(2, "0")} / 09</strong> principles acknowledged · confirmation pending</p>
            <progress aria-label="Principles acknowledged" value={checked.length} max={9} />
            {checked.length < 9 && <nav aria-label="Outstanding acknowledgements">
              {sections.filter(section => section.id.startsWith("principle-") &&
                !checked.includes(Number(section.id.slice(10)) - 1)).map(section =>
                <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}
            </nav>}
            <button name="finalConfirmation" value="yes" disabled={checked.length !== 9}>Confirm acknowledgement and continue</button>
          </div>
        </section>}
      </form>
    </article>
  );
}
