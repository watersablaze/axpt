"use client";

import { useEffect, useState, type ReactNode } from "react";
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

  function section(section: Section) {
    return <section><h2>{section.title}</h2>{section.content}</section>;
  }

  return (
    <article className={styles.scroll}>
      <header>
        <h1>{edition.title}</h1>
        {edition.subtitle && <p>{edition.subtitle}</p>}
        {edition.introduction}
        {!recipient && <p>Edition review preview</p>}
      </header>
      <form action={recipient ? confirm : undefined}>
        {section(edition.origin)}
        {section(edition.preamble)}
        {edition.movements.map((movement, movementIndex) => (
          <section key={movementIndex} className={styles.movement}>
            <h2>{movement.title}</h2>
            {movement.content}
            {movement.principles.map((principle, index) => {
              const ordinal = index + (movementIndex ? edition.movements[0].principles.length : 0);
              return <section key={ordinal}>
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
        {section(edition.commitment)}
        {section(edition.standing)}
        {recipient && <section className={styles.confirm}>
          <p role="status">{checked.length} of 9 principles acknowledged in this browser.</p>
          <button name="finalConfirmation" value="yes" disabled={checked.length !== 9}>Confirm individual acknowledgement</button>
        </section>}
      </form>
    </article>
  );
}
