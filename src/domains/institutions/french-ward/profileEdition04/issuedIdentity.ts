import { createHash } from "node:crypto";
import { nativePayload, publicationDigest, type NativePayload } from "@/domains/instruments/atelier/nativeContent";
import { domains, edition04 } from "./composition";

export const profile04Reference = edition04.resource.resourceReference;
export const profile04Edition = edition04.resource.resourceVersion;
export const profile04CompositionDigest = createHash("sha256")
  .update(JSON.stringify({ reference: profile04Reference, edition: profile04Edition, domains })).digest("hex");

export function profile04NativePayload(identity: {
  instrumentId: string; versionId: string; title: string; origin: string;
}): NativePayload {
  return nativePayload.parse({
    ...identity, format: 1, reference: profile04Reference, edition: profile04Edition, mode: "NATIVE",
    supportingDocument: null, blocks: [
      { type: "byline", text: "Editorial composition SHA-256 " + profile04CompositionDigest },
      ...domains.flatMap(domain => [
        { type: "section", text: domain.title },
        ...domain.subjects.flatMap(subject => [
          { type: "subsection", text: subject.title },
          ...subject.blocks.map(block => "text" in block
            ? { type: "paragraph", text: block.text }
            : { type: "list", ordered: block.kind === "ol", items: block.items }),
        ]),
      ]),
    ],
  });
}

export function expectedProfile04Digest(edition: {
  instrument: { id: string; title: string }; version: { id: string }; origin: { displayName: string };
}) {
  return publicationDigest(profile04NativePayload({
    instrumentId: edition.instrument.id, versionId: edition.version.id,
    title: edition.instrument.title, origin: edition.origin.displayName,
  }));
}
