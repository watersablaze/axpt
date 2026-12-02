export const LOE_DECLARATION_VERSION =
  "FW-LOE-ETHICAL-2026-V2" as const;

export const LOE_ETHICAL_TITLE =
  "Expression of Ethical Commercialization";

export const LOE_ETHICAL_PARAGRAPHS = [
  "We seek to advance the responsible commercialization of natural resources through lawful trade, transparent relationships and respect for the people, communities and lands from which these resources originate.",
  "Our purpose is to create lasting economic opportunities, encourage local and collective development, and establish commercial relationships founded on integrity, accountability and mutual benefit.",
] as const;

export function loeParticipationStatement(partnership?: string) {
  return partnership
    ? `Through this expression, we declare our intention to participate within the commercial framework established through ${partnership}, in accordance with these principles.`
    : "Through this expression, we declare our intention to engage with French-Ward, Inc. in accordance with these principles.";
}

export const LOE_CLOSING_DECLARATION =
  "I am authorized to submit this expression and confirm that the information provided is accurate to the best of my knowledge.";

export const LOE_ETHICAL_AFFIRMATION =
  "We affirm the principles of ethical commercialization stated in this instrument.";

export const LOE_NON_BINDING_DECLARATION =
  "I understand that this expression does not constitute a binding sale, purchase, financing or commission agreement.";


import type {
  LoeDeclarationSnapshot,
} from "./loeContract";

/**
 * Construct from trusted, server-resolved partnership context.
 *
 * This function itself establishes no identity or authority.
 */
export function buildLoeDeclarationSnapshot(
  partnership?: string,
): LoeDeclarationSnapshot {
  return {
    version: LOE_DECLARATION_VERSION,
    language: "en",
    title: LOE_ETHICAL_TITLE,
    paragraphs: [
      ...LOE_ETHICAL_PARAGRAPHS,
      loeParticipationStatement(partnership),
    ],
    affirmations: {
      ethicalAffirmation: LOE_ETHICAL_AFFIRMATION,
      accuracyAffirmation: LOE_CLOSING_DECLARATION,
      nonBindingAffirmation: LOE_NON_BINDING_DECLARATION,
    },
  };
}
