function paragraphs(body: string) {
  return body.trim().split(/\n\n+/).filter(Boolean).map((text, index) => (
    <p key={index}>{/^\*\*[^\n]+\*\*$/.test(text) ? <strong>{text.slice(2, -2)}</strong> : text}</p>
  ));
}

export function manifestoEdition(raw: string) {
  const source = raw.replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n+/, "");
  const parts = source.split(/^## (.+)\n/gm);
  const title = parts[0].trim().replace(/^# /, "");
  const expected = ["FOUNDATIONAL MANIFESTO", "ORIGIN", "PREAMBLE", "MOVEMENT I", "MOVEMENT II", "THE LIVING COMMITMENT", "OUR STANDING"];
  if (parts.length !== 15 || expected.some((label, index) => parts[index * 2 + 1] !== label)) throw Error("ECN_MANUSCRIPT_STRUCTURE_INVALID");

  const section = (index: number) => ({ title: parts[index * 2 + 1], content: paragraphs(parts[index * 2 + 2]) });
  function movement(index: number, numbering: string[]) {
    const sections = parts[index * 2 + 2].split(/^### (.+)\n/gm);
    if (sections.length !== numbering.length * 2 + 1 ||
        numbering.some((number, i) => !sections[i * 2 + 1].startsWith(number + ". "))) throw Error("ECN_MANUSCRIPT_STRUCTURE_INVALID");
    return {
      title: parts[index * 2 + 1],
      content: paragraphs(sections[0]),
      principles: numbering.map((_, i) => ({ title: sections[i * 2 + 1], content: paragraphs(sections[i * 2 + 2]) })),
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
