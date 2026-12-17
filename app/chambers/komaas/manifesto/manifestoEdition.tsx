import { Fragment } from "react";
import { ethicalAccents } from "./manifestoStudy";
import styles from "./manifesto-scroll.module.css";

function paragraphs(body: string, passage?: number) {
  return body.trim().split(/\n\n+/).filter(Boolean).map((text, index) => {
    const ranges = passage === undefined ? [] : ethicalAccents[passage]?.[index] ?? [];
    let cursor = 0;
    const segments = ranges.map(([start, length]) => {
      const prefix = text.slice(cursor, start);
      cursor = start + length;
      return <Fragment key={start}>{prefix}<strong>{text.slice(start, cursor)}</strong></Fragment>;
    });
    return <p key={index} className={passage === 13 && index >= 4 ? styles.refrain : undefined}>
      {segments}{text.slice(cursor)}
    </p>;
  });
}

function sectionBody(body: string, passage: number) {
  const trimmed = body.trim();
  const heading = trimmed.match(/^\*\*([^\n]+)\*\*\n\n/);
  return {
    subtitle: heading?.[1],
    content: paragraphs(heading ? trimmed.slice(heading[0].length) : trimmed, passage),
  };
}

export function manifestoEdition(raw: string) {
  const source = raw.replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n+/, "");
  const parts = source.split(/^## (.+)\n/gm);
  const title = parts[0].trim().replace(/^# /, "");
  const expected = ["FOUNDATIONAL MANIFESTO", "ORIGIN", "PREAMBLE", "MOVEMENT I", "MOVEMENT II", "THE LIVING COMMITMENT", "OUR STANDING"];
  if (parts.length !== 15 || expected.some((label, index) => parts[index * 2 + 1] !== label)) throw Error("ECN_MANUSCRIPT_STRUCTURE_INVALID");

  const section = (index: number) => ({ title: parts[index * 2 + 1], ...sectionBody(parts[index * 2 + 2], ({ 1: 0, 2: 1, 5: 13, 6: 14 } as Record<number, number>)[index]) });
  function movement(index: number, numbering: string[]) {
    const sections = parts[index * 2 + 2].split(/^### (.+)\n/gm);
    if (sections.length !== numbering.length * 2 + 1 ||
        numbering.some((number, i) => !sections[i * 2 + 1].startsWith(number + ". "))) throw Error("ECN_MANUSCRIPT_STRUCTURE_INVALID");
    return {
      title: parts[index * 2 + 1],
      ...sectionBody(sections[0], index === 3 ? 2 : 7),
      principles: numbering.map((_, i) => ({ title: sections[i * 2 + 1], ...sectionBody(sections[i * 2 + 2], (index === 3 ? 3 : 8) + i) })),
    };
  }

  return {
    title,
    subtitle: parts[1],
    introduction: paragraphs(parts[2]),
    origin: section(1),
    preamble: section(2),
    movements: [movement(3, ["I", "II", "III", "IV"]), movement(4, ["V", "VI", "VII", "VIII", "IX"])] as const,
    commitment: section(5),
    standing: section(6),
  };
}
