"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import styles from "./manifesto-scroll.module.css";

type Section = { title: string; content: ReactNode };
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

export default function ManifestoScroll({ edition, draftKey, confirm }: {
  edition: Edition;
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
    const readingLine = () => Math.min(150, window.innerHeight * 0.3);
    let frame = 0;
    let measured = false;
    let storageTimer = 0;
    let position: { id: string; offset: number; hash: string } | null = null;

    function savePosition() {
      window.clearTimeout(storageTimer);
      if (!measured) return;
      try {
        if (position) localStorage.setItem(readingKey, JSON.stringify(position));
        else localStorage.removeItem(readingKey);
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
      const reload = performance.getEntriesByType("navigation").some(entry =>
        (entry as PerformanceNavigationTiming).type === "reload");
      if (!window.location.hash || reload) {
        try {
          const saved: { id?: string; offset?: number; hash?: string } | null = JSON.parse(localStorage.getItem(readingKey) ?? "null");
          const anchor = anchors.find(element => element.id === saved?.id);
          if (anchor && (!window.location.hash || saved?.hash === window.location.hash) && typeof saved?.offset === "number" && Number.isFinite(saved.offset)) {
            const offset = Math.max(0, Math.min(saved.offset, anchor.getBoundingClientRect().height));
            window.scrollBy({ top: anchor.getBoundingClientRect().top + offset - readingLine() });
          }
        } catch { /* An absent or invalid record leaves the scroll at its current position. */ }
      }
      update();
    });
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

  function section(id: string, section: Section) {
    return <section id={id} tabIndex={-1} data-reading-anchor className={styles.chapter}><h2>{section.title}</h2>{section.content}</section>;
  }

  return (
    <article className={styles.scroll} ref={scroll}>
      <header className={styles.hero}>
        <h1>{edition.title}</h1>
        <div className={styles.heroCopy}>
          {edition.subtitle && <p className={styles.subtitle}>{edition.subtitle}</p>}
          <div className={styles.introduction}>{edition.introduction}</div>
          {!recipient && <p className={styles.preview}>Edition review preview</p>}
        </div>
      </header>
      <div className={styles.layout}>
        <aside className={styles.navigator} onKeyDown={event => {
          if (event.key === "Escape" && navigationOpen) {
            setNavigationOpen(false);
            navigationToggle.current?.focus();
          }
        }}>
          <div className={styles.navigatorHeader}>
            <span>Contents</span>
            <button type="button" ref={navigationToggle} aria-expanded={navigationOpen}
              aria-controls="manifesto-contents" onClick={() => setNavigationOpen(open => !open)}>
              Contents <span aria-hidden="true">{navigationOpen ? "−" : "+"}</span>
            </button>
            <div className={styles.position}>
              <label htmlFor="manifesto-reading-position">Reading position</label>
              <span aria-hidden="true">{readingProgress}%</span>
              <progress id="manifesto-reading-position" value={readingProgress} max={100} />
            </div>
          </div>
          <nav id="manifesto-contents" aria-label="Manifesto contents" data-open={navigationOpen}>
            <ul>
              {sections.map(section => <li key={section.id} data-nested={"nested" in section && section.nested}>
                <a href={`#${section.id}`} aria-current={activeSection === section.id ? "location" : undefined}
                  onClick={() => setNavigationOpen(false)}>{section.title}</a>
              </li>)}
            </ul>
          </nav>
        </aside>
        <form className={styles.manuscript} action={recipient ? confirm : undefined}>
          {section("origin", edition.origin)}
          {section("preamble", edition.preamble)}
          {edition.movements.map((movement, movementIndex) => (
            <section key={movementIndex} id={`movement-${movementIndex + 1}`} tabIndex={-1} data-reading-anchor className={styles.movement}>
              <h2>{movement.title}</h2>
              {movement.content}
              {movement.principles.map((principle, index) => {
                const ordinal = index + (movementIndex ? edition.movements[0].principles.length : 0);
                return <section key={ordinal} id={`principle-${ordinal + 1}`} tabIndex={-1} data-reading-anchor className={styles.principle}>
                  <h3>{principle.title}</h3>
                  {principle.content}
                  {recipient && <label>
                    <input type="checkbox" name="principle" value={ordinal + 1} checked={checked.includes(ordinal)}
                      onChange={event => toggle(ordinal, event.currentTarget.checked)} />
                    Acknowledge {principle.title}
                  </label>}
                </section>;
              })}
            </section>
          ))}
          {section("living-commitment", edition.commitment)}
          {section("our-standing", edition.standing)}
          {recipient && <section className={styles.confirm}>
            <p role="status">{checked.length} of 9 principles acknowledged in this browser.</p>
            <button name="finalConfirmation" value="yes" disabled={checked.length !== 9}>Confirm individual acknowledgement</button>
          </section>}
        </form>
      </div>
    </article>
  );
}
