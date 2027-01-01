const fields = {
  objectives: {
    MARKETS: "Access to international markets", CONTINUITY: "Long-term commercial relationships",
    LOCAL_DEVELOPMENT: "Local economic development", PRODUCTION: "Processing and production development",
  },
  capacity: {
    OWNER: "Resource owner", PRODUCER: "Mining / production", SUPPLIER: "Authorized supplier",
    PROCESSOR: "Processing / refinery", REPRESENTATIVE: "Commercial representative",
  },
  classification: {
    ROUGH: "Natural rough diamonds", POLISHED: "Natural polished diamonds",
    LAB_GROWN: "Laboratory-grown diamonds", OTHER_NATURAL_RESOURCE: "Other natural resource",
    TO_CONFIRM: "To be confirmed", SERVICES_ONLY: "Services only",
  },
  supply: {
    NOW: "Available now", UPON_AGREEMENT: "Available upon agreement",
    CONTINUING: "Continuing supply", DISCUSS: "To be discussed",
  },
};

export function projectInstitutionalExpression(particulars: unknown) {
  if (!particulars || typeof particulars !== "object" || Array.isArray(particulars)) return [];
  const record = particulars as Record<string, unknown>;
  return Object.entries(fields).map(([field, labels]) => {
    const stored = record[field];
    const values = Array.isArray(stored) ? stored : [stored];
    const known = labels as Record<string, string>;
    return { field, values: [...new Set(values.flatMap(value =>
      typeof value === "string" && Object.hasOwn(known, value) ? [known[value]] : []))] };
  }).filter(row => row.values.length > 0);
}
