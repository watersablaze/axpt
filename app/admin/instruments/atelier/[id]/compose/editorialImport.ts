import type { NativePayload } from "@/domains/instruments/atelier/nativeContent";

type Block = NativePayload["blocks"][number];

// Plain text plus a small line-based Markdown subset. All imported values remain text.
export function importFormattedText(input: string, replacement = false): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  function flush() {
    if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  }

  const lines = input.split(/\r?\n/).map(value => value.trim());
  if (replacement) {
    while (lines[0] === "") lines.shift();
    const title = /^#\s+(.+)$/.exec(lines[0] ?? "");
    const subtitle = /^Subtitle:\s+(.+)$/.exec(lines[1] ?? "");
    if (title && subtitle) {
      blocks.push({ type: "byline", text: title[1], subtitle: subtitle[1] });
      lines.splice(0, 2);
    }
  }
  for (const line of lines) {
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const item = /^([-*]|\d+[.)])\s+(.+)$/.exec(line);
    if (!line) {
      flush();
    } else if (heading) {
      flush();
      blocks.push({ type: heading[1].length === 3 ? "subsection" : "section", text: heading[2] });
    } else if (item) {
      flush();
      const ordered = /^\d/.test(item[1]);
      const previous = blocks.at(-1);
      if (previous?.type === "list" && previous.ordered === ordered) previous.items.push(item[2]);
      else blocks.push({ type: "list", ordered, items: [item[2]] });
    } else if (line.startsWith("> ")) {
      flush();
      blocks.push({ type: "declaration", text: line.slice(2) });
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}
