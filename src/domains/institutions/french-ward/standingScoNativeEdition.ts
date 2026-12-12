import { createHash } from "node:crypto";
import { nativeBlocks } from "@/domains/instruments/atelier/nativeBlocks";
import { FRENCH_WARD_STANDING_SCO } from "./frenchWardStandingSoftCorporateOffer";

const original = FRENCH_WARD_STANDING_SCO;
const conclusion = "This document is not a payment instruction.";
const amendment = "Any activation payment remains subject to independent verification of the transaction-specific product and allocation, applicable regulatory obligations, authorized payment beneficiaries and agreed financial safeguards before funds are released.";

function sortFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortFields);
  if (value && typeof value === "object") return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, field]) => [key, sortFields(field)]),
  );
  return value;
}

function commercialDigest(content: unknown) {
  return createHash("sha256").update(JSON.stringify(sortFields({
    key: "STANDING_SOFT_CORPORATE_OFFER", version: original.edition, content,
  }))).digest("hex");
}

export const standingScoBaselineDigest = "c46bdf91e8ec459dc451af4fed81e6f173cd1b9bde15885eefb23e39de4e5b34";

export function standingScoNativeEdition() {
  const section = original.sections[4];
  if (commercialDigest(original) !== standingScoBaselineDigest ||
      section.title !== "Good-Faith TAP and activation" || !section.text.endsWith(conclusion)) {
    throw new Error("Standing SCO baseline changed");
  }
  const content = { ...original, sections: original.sections.map((item, index) => index === 4
    ? { ...item, text: section.text.slice(0, -conclusion.length) + amendment + " " + conclusion }
    : item) };
  const blocks = nativeBlocks.parse([
    { type: "byline", text: content.subtitle },
    { type: "table", caption: "Commercial particulars", columns: ["Particular", "Terms"], rows: [
      ["Product", content.product], ["Origin", content.origin], ["Purity", content.purity],
      ["Initial tranche", content.minimumInitialTranche], ["Source", content.source],
      ["Indicative pricing", content.pricing], ["Good-Faith TAP", content.tap],
    ] },
    ...content.sections.flatMap((item, index) => [
      { type: "section", text: String(index + 1).padStart(2, "0") + " · " + item.title },
      { type: "paragraph", text: item.text },
    ]),
    { type: "section", text: "Procedure" },
    { type: "list", ordered: true, items: content.procedure },
    { type: "paragraph", text: content.engagement },
    { type: "declaration", text: content.closing },
  ]);
  return { title: content.title, reference: content.reference, edition: content.edition,
    origin: content.issuer, digest: commercialDigest(content), blocks };
}
