export const KOMAAS_ROYAL_INTRODUCTION_STREAM = "KOMAAS_ROYAL_INTRODUCTION";
export const ROYAL_INTRODUCTION_SLOTS = ["royal-01", "royal-02", "royal-03", "royal-04", "royal-05"] as const;
export type RoyalIntroductionSlot = string;

export function isRoyalIntroductionSlot(value: unknown): value is RoyalIntroductionSlot {
  return typeof value === "string" && (ROYAL_INTRODUCTION_SLOTS.some(slot => slot === value) || /^royal-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value));
}

export const INTRODUCTION_CONSENTS = ["PENDING", "RECORDED", "DECLINED", "WITHDRAWN"] as const;
export const INTRODUCTION_STANDINGS = ["PREPARATION", "READY", "INTRODUCED", "CLOSED"] as const;
export const ROYAL_FIELDS = [
  ["name", "Individual name", 160], ["title", "Individual title", 160],
  ["institution", "Represented institution", 200], ["capacity", "Representative capacity", 160],
  ["jurisdiction", "Jurisdiction", 120], ["particulars", "Introduction particulars", 3000],
  ["notes", "Internal coordination notes", 3000],
] as const;

export type RoyalIntroduction = Record<typeof ROYAL_FIELDS[number][0], string> & {
  consent: typeof INTRODUCTION_CONSENTS[number];
  standing: typeof INTRODUCTION_STANDINGS[number];
};
export type RoyalIntroductionRecord = { slot: RoyalIntroductionSlot; revision: string; updatedAt: string; details: RoyalIntroduction };
export type RoyalIntroductionSave = (input: {
  slot: RoyalIntroductionSlot | null; revision: string | null; details: RoyalIntroduction;
}) => Promise<RoyalIntroductionRecord>;

export function parseRoyalIntroduction(raw: unknown): RoyalIntroduction {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("ROYAL_INTRODUCTION_INVALID");
  const input = raw as Record<string, unknown>;
  const fields = Object.fromEntries(ROYAL_FIELDS.map(([key, , max]) => {
    const value = input[key];
    if (typeof value !== "string" || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
      throw Error("ROYAL_INTRODUCTION_INVALID");
    }
    return [key, value.trim()];
  })) as Record<typeof ROYAL_FIELDS[number][0], string>;
  const consent = INTRODUCTION_CONSENTS.find(value => value === input.consent);
  const standing = INTRODUCTION_STANDINGS.find(value => value === input.standing);
  if (!fields.name || !consent || !standing ||
      ((standing === "READY" || standing === "INTRODUCED") && (consent !== "RECORDED" || !fields.institution || !fields.capacity))) {
    throw Error("ROYAL_INTRODUCTION_INVALID");
  }
  return { ...fields, consent, standing };
}
