"use client";

import { useEffect, useState } from "react";
import styles from "./orientation.module.css";

type Section = { id: string; title: string };

export default function OrientationContents({ sections }: { sections: Section[] }) {
  const [current, setCurrent] = useState(sections[0]?.id);

  useEffect(() => {
    const pane = document.getElementById("arp-reading-pane");
    if (!pane) return;
    const elements = sections.map(section => document.getElementById(section.id));
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const scrollsIndependently = getComputedStyle(pane).overflowY === "auto";
        const readingLine = (scrollsIndependently ? pane.getBoundingClientRect().top : 0) + 40;
        let lastPassed = 0;
        elements.forEach((element, index) => {
          if (element && element.getBoundingClientRect().top <= readingLine) lastPassed = index;
        });
        const atEnd = scrollsIndependently
          ? pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 2
          : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
        const index = atEnd ? sections.length - 1 : lastPassed;
        setCurrent(sections[index]?.id);
      });
    };
    update();
    pane.addEventListener("scroll", update, { passive: true });
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("hashchange", update);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      pane.removeEventListener("scroll", update);
      window.removeEventListener("scroll", update);
      window.removeEventListener("hashchange", update);
      window.removeEventListener("resize", update);
    };
  }, [sections]);

  return (
    <nav className={styles.contents} aria-labelledby="orientation-contents-heading">
      <h2 id="orientation-contents-heading">Orientation Contents</h2>
      <ol>{sections.map(section => (
        <li key={section.id}><a href={"#" + section.id} aria-current={current === section.id ? "location" : undefined}>{section.title}</a></li>
      ))}</ol>
    </nav>
  );
}
