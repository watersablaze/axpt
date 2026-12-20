/** Buyer-facing categories; stored in the existing program field for compatibility. */
export const COMMODITY_CATEGORIES = [
  "Precious Metals",
  "Precious & Semi-Precious Stones",
  "Industrial & Strategic Minerals",
  "Base Metals",
  "Energy Commodities",
  "Agricultural Commodities",
  "Other Commodities",
  "To Be Determined",
] as const;

/** Keep historical values selectable in registry filters and referral tooling. */
export const INTAKE_PROGRAM_OPTIONS = [
  ...COMMODITY_CATEGORIES,
  "French-Ward Gold",
  "Bafoula Cooperative",
  "AXPT Strategic Intake",
  "General",
  "Other",
] as const;
