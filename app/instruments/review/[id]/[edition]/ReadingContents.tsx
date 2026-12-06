"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./desk.module.css";

export default function ReadingContents({ contents }: { contents: { id: string; title: string }[] }) {
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState(contents[0]?.id);

  useEffect(() => {
    const desk = nav.current?.closest("[data-profile]");
    if (!desk) return;
    const scrollPane = desk.closest("[data-reading-scroll]");
    let frame = 0;
    function update() {
      const headings = Array.from(desk!.querySelectorAll<HTMLElement>("article h2[id]"));
      const readingTop = Math.max(0, scrollPane?.getBoundingClientRect().top ?? 0) + 80;
      let current = headings[0]?.id;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top > readingTop) break;
        current = heading.id;
      }
      setActive(current);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    schedule();
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [contents]);

  return (
    <nav ref={nav} className={styles.contents} aria-label="Document contents">
      <h2>Contents</h2>
      <ul>{contents.map(section => (
        <li key={section.id}>
          <a href={"#" + section.id} aria-current={active === section.id ? "location" : undefined} onClick={() => setActive(section.id)}>{section.title}</a>
        </li>
      ))}</ul>
    </nav>
  );
}
