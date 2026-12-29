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


export default function ManifestoScroll({ edition, draftKey, confirm, welcome, readingContext = "administrator" }: {
  edition: Edition;
  readingContext?: "administrator" | "institutional" | "personal";
  welcome?: { institution: string; representative: string };
  /** Opaque key from the server, scoped to recipient, reception and edition digest. */
  draftKey?: string;
  confirm?: (data: FormData) => Promise<void>;
}) {
  const [welcomeEntered, setWelcomeEntered] = useState(false);
  const [draft, setDraft] = useState<{ key: string; checked: number[] }>();
  const completeEdition = edition.movements.reduce((count, movement) => count + movement.principles.length, 0) === 9;
  const recipient = readingContext !== "personal" && Boolean(confirm && draftKey && completeEdition);
  const checked = recipient && draft?.key === draftKey ? draft?.checked ?? [] : [];

  const [activeSection, setActiveSection] = useState("");
  const [readingProgress, setReadingProgress] = useState(0);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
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
  const readingKey = readingContext === "personal"
    ? "ecn-manifesto-reading:edition-01-personal-reading"
    : `ecn-manifesto-reading:${draftKey ?? (readingContext === "institutional" ? "edition-01-institutional-reading" : "edition-01-admin-preview")}`;

  useEffect(() => {
    const article = scroll.current;
    if (!article) return;
    const anchors = Array.from(article.querySelectorAll<HTMLElement>("[data-reading-anchor]"));
    const reverseAnchors = [...anchors].reverse();
    const readingLine = () => article.getBoundingClientRect().top + article.clientHeight * 0.3;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fields = Array.from(article.querySelectorAll<HTMLElement>("[data-living-line]"));
    const arrivals = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!reducedMotion.matches) entry.target.setAttribute("data-arriving", "");
        arrivals.unobserve(entry.target);
      }
    }, { root: article, rootMargin: "0px 0px -22% 0px" });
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
      const progress = Math.round(100 * Math.max(0, Math.min(1,
        article!.scrollTop / Math.max(1, article!.scrollHeight - article!.clientHeight))));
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
    article.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("pagehide", savePosition);
    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(article);
    return () => {
      window.cancelAnimationFrame(restore);
      window.cancelAnimationFrame(frame);
      savePosition();
      article.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("pagehide", savePosition);
      reducedMotion.removeEventListener("change", scheduleUpdate);
      arrivals.disconnect();
      observer.disconnect();
    };
  }, [readingKey, welcomeEntered]);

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
      {field && <div className={styles.livingLine}><LivingPillars movement selection={field === 1 ? [1,2,3,4] : [5,6,7,8,9]} acknowledged={checked.map(index => index + 1)} /></div>}
      <div className={styles.chapter}>
        <span className={styles.ordinal} aria-hidden="true">{ordinal}</span>
        {id.startsWith("principle-") && <svg className={styles.principlePillar} viewBox="0 0 24 64" aria-hidden="true"><rect x="9" y={44-Number(id.slice(10))*3} width="6" height={12+Number(id.slice(10))*3} fill="#898b72"/><path d={`M5 ${44-Number(id.slice(10))*3}H19 M5 56H19`} stroke="#525b49"/></svg>}
        {heading}
        {section.subtitle && <p className={styles.subtitle}>{section.subtitle}</p>}
      </div>
      <div className={styles.prose}>{section.content}{acknowledgement}</div>
    </section>;
  }

  const activeTitle = sections.find(section => section.id === activeSection)?.title ?? "Opening";
  if (recipient && welcome && !welcomeEntered) return (
    <section className={styles.networkWelcome} aria-labelledby="network-welcome-title">
        <div className={styles.welcomeHeader}><span>AXPT · Institutional onboarding</span><span>Komaas · French-Ward</span></div>
        <p className={styles.eyebrow}>Private reception</p>
        <div className={styles.recognition}><small>In recognition of</small><strong>{welcome.institution}</strong><span>Represented by {welcome.representative}</span></div>
        <div className={styles.welcomeHero}><div><h2 id="network-welcome-title">We welcome you into a shared horizon.</h2><p>We honour the heritage your institution carries and the contribution it brings to our growing network.</p></div><LivingPillars /></div>
        <p>Through Komaas and French-Ward, we are cultivating a coordinated foundation for the ethical commercialization of mineral resources — honouring the dignity of their origin, the responsibility of their stewardship and the enduring value of the relationships through which they enter the world.</p>
        <p>This institutional onboarding introduces our foundational principles, provides the means to present your resources and commercial interests, and establishes the basis for continuing coordination within our network.</p>
        <div className={styles.calmPetition}><div><small>Our collective intent</small><h3>This is not a competition.</h3><p>It is a <em>Calm Petition.</em></p></div><div><p>There is no need to hasten, compete for attention or measure your institution against another. Each institution is received in its own standing, with due regard for its circumstances and the space to express what it brings forward.</p><p>We invite you to approach this relationship with patience, clarity and confidence in the value of your contribution. The advancement of another institution need not come at the expense of your own.</p></div></div>
        <p className={styles.eyebrow}>Institutional onboarding</p><h3>The Passage Ahead</h3>
        <ol className={styles.passageAhead}><li><small>01 · Alignment</small><strong>Manifesto</strong><span>Encounter and acknowledge our foundational principles.</span></li><li><small>02 · Expression</small><strong>Letter of Expression</strong><span>Present your institutional and commercial particulars.</span></li><li><small>03 · Reception</small><strong>Submission confirmation</strong><span>Receive confirmation and guidance for continuing coordination.</span></li></ol>
        <p>Each commercial opportunity develops according to the readiness of the resources, the alignment of the participants and the agreements established between them.</p>
        <button type="button" onClick={() => setWelcomeEntered(true)}>Enter the Eco-Nommo Manifesto</button>
        <p className={styles.welcomeFooter}>Recognition · Alignment · Participation</p>
      </section>
  );

  return (
    <article className={styles.scroll}>
      <div className={styles.bar} onKeyDown={event => {
        if (event.key === "Escape" && navigationOpen) {
          setNavigationOpen(false);
          navigationToggle.current?.focus();
        }
      }}>
        <strong>ECO—NOMMO / 01</strong>
        <span className={styles.stage}>{readingContext === "personal" ? "Foundational reading" : "01 Alignment · 02 Expression · 03 Reception"}</span>
        <span className={styles.where}>{activeTitle}</span>
        <button type="button" ref={navigationToggle} aria-expanded={navigationOpen} aria-controls="manifesto-contents"
          onClick={() => setNavigationOpen(open => !open)}>Index</button>
        <progress className={styles.track} aria-label="Reading position" value={readingProgress} max={100} />
        <nav id="manifesto-contents" aria-label="Manifesto contents" hidden={!navigationOpen} className={styles.index}>
          {sections.map(section => <a key={section.id} href={`#${section.id}`}
            aria-current={activeSection === section.id ? "location" : undefined}
            onClick={() => setNavigationOpen(false)}><span className={styles.indexNumeral}>{section.id.startsWith("principle-") ? ["I","II","III","IV","V","VI","VII","VIII","IX"][Number(section.id.slice(10))-1] : ""}</span><span>{section.id.startsWith("principle-") ? section.title.replace(/^[IVX]+[.·\s]+/, "") : section.title}</span><span className={styles.indexCheck}>{section.id.startsWith("principle-") && checked.includes(Number(section.id.slice(10)) - 1) && <svg viewBox="0 0 16 16" width="16" height="16" role="img" aria-label="Acknowledged in draft"><circle cx="8" cy="8" r="7" fill="#78866e"/><path d="M4 8l3 3 5-6" fill="none" stroke="white" strokeWidth="1.5"/></svg>}</span></a>)}
        </nav>
      </div>
      <div className={styles.readingPane} ref={scroll} tabIndex={0} aria-label="Manifesto reading folio">
      {resume && <div className={styles.resume}>Resume your previous reading position?
        <button type="button" onClick={() => {
          const anchor = document.getElementById(resume.id);
          if (anchor) {
            anchor.focus({ preventScroll: true });
            const pane = scroll.current;
            if (pane) pane.scrollBy({ top: anchor.getBoundingClientRect().top + resume.offset - pane.getBoundingClientRect().top - pane.clientHeight * 0.3 });
          }
          setResume(null);
        }}>Resume</button>
      </div>}
      <header id="manifesto-cover" className={styles.hero} data-living-line>
        <div className={styles.livingLine}><LivingPillars acknowledged={checked.map(index => index + 1)} /></div>
        {welcome && <p className={styles.welcomeIdentity}>Prepared for <strong>{welcome.representative}</strong><br />{welcome.institution}</p>}
        <p className={styles.eyebrow}>Edition 01{!recipient && (readingContext === "personal" ? " · Personal reading" : readingContext === "institutional" ? " · Institutional reading" : " · Administrator review")}</p>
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
      </div>
      {recipient && <footer className={styles.readingStatus}><span>Foundational acknowledgement · draft</span><strong>{checked.length} / 9</strong><progress aria-label="Draft acknowledgements" value={checked.length} max={9} /></footer>}
    </article>
  );
}
