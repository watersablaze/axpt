"use client";

import { useEffect, useState } from "react";
import styles from "./transaction-intake.module.css";

const SECTIONS = [
  { id: "counterparty", label: "Identity & Representation" },
  { id: "transaction", label: "Purchase Requirements" },
  { id: "delivery", label: "Delivery & Verification" },
  { id: "settlement", label: "Financial Arrangements" },
  { id: "readiness", label: "Documentary Readiness" },
  { id: "submission", label: "Review & Submission" },
] as const;

export default function IntakeNavigation() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const nav = document.querySelector('[data-loi-navigation]');
      const compact = window.matchMedia("(max-width: 860px)").matches;
      const threshold = compact ? (nav?.getBoundingClientRect().height ?? 72) + 24 : 80;
      let current: string = SECTIONS[0].id;
      for (const section of SECTIONS) {
        const element = document.getElementById(section.id);
        if (element && element.getBoundingClientRect().top <= threshold) current = section.id;
      }
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 8) current = SECTIONS[SECTIONS.length - 1].id;
      setActive(current);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("toggle", schedule, true);
    schedule();
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("toggle", schedule, true);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return <nav className={styles.instrumentNav} aria-label="Intake sections" data-loi-navigation>
    <div className={styles.navigationTitle}>
      <strong>Letter of Intent</strong>
      <span>Section navigation</span>
    </div>
    <div className={styles.navigationLinks}>
      {SECTIONS.map((section, index) => <a key={section.id} href={`#${section.id}`} aria-current={active === section.id ? "location" : undefined} onClick={() => setActive(section.id)}>
        <span>{String(index + 1).padStart(2, "0")}</span><strong>{section.label}</strong>
      </a>)}
    </div>
    <label className={styles.mobileNav}>
      <span>Jump to section</span>
      <select value={active} onChange={event => {
        const id = event.target.value;
        setActive(id);
        const target = document.getElementById(id);
        const nav = document.querySelector('[data-loi-navigation]');
        if (target) {
          const offset = (nav?.getBoundingClientRect().height ?? 72) + 12;
          const top = window.scrollY + target.getBoundingClientRect().top - offset;
          window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
        }
      }}>
        {SECTIONS.map((section, index) => <option value={section.id} key={section.id}>{String(index + 1).padStart(2, "0")} · {section.label}</option>)}
      </select>
    </label>
    <div className={styles.navigationFooter}>Preliminary commercial intent<br/>French-Ward, Inc.</div>
  </nav>;
}

