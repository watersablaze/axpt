import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { OrientationChapter } from "./OrientationChapters";
import { OrientationNavigation } from "./OrientationNavigation";
import type { Specimen } from "./OrientationGallery";
import manifest from "./manifest.json";
import "./orientation.css";

export function parseOrientationChapter(value: unknown): number | null {
  return typeof value === "string" && /^[0-7]$/.test(value) ? Number(value) : null;
}

// Source images are retained privately. Only assets needed by the currently requested
// chapter are serialized by this server component after the enclosing Chamber has
// admitted the viewer. No specimen images are added to public/.
const files = manifest.fileInfo as Record<string, { mime: string; sha256: string; bytes: number }>;
const usage = manifest.usage as Record<string, { specimens: number[]; artwork: string[] }>;
async function image(name: string) {
  const item = files[name];
  if (!item || !item.mime.startsWith("image/")) throw new Error("Unexpected orientation image");
  const bytes = await readFile(path.join(process.cwd(), "app/chambers/komaas/_consortiumOrientation/assets", name));
  return `data:${item.mime};base64,${bytes.toString("base64")}`;
}
export default async function OrientationFolio({ chapter }: { chapter: number }) {
  const content = usage[String(chapter)];
  if (!content) throw new Error("Unknown orientation chapter");
  const specimens: Specimen[] = await Promise.all(content.specimens.map(async id => {
    const spec = manifest.specimens.find(x => x.n === id);
    if (!spec) throw new Error("Orientation specimen missing");
    return { n: spec.n, title: spec.title, caption: spec.caption, short: spec.short, src: await image(spec.file) };
  }));
  const illustrations = Object.fromEntries(await Promise.all(content.artwork.map(async name => [name, await image(name)] as const)));
  return <OrientationNavigation chapter={chapter} footnote={manifest.footnote}>
    <OrientationChapter key={chapter} chapter={chapter} specimens={specimens} illustrations={illustrations} />
  </OrientationNavigation>;
}
