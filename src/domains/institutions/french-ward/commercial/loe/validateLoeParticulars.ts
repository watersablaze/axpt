import {
  LOE_AFFIRMATIONS,
  LOE_CHOICES,
  LOE_MULTI_SELECT,
  LOE_OPTIONAL_SELECTIONS,
  LOE_OPTIONAL_TEXT,
  LOE_REQUIRED_SELECTIONS,
  LOE_REQUIRED_TEXT,
  type LoeValidationIssue,
  type LoeValidationResult,
} from "./loeContract";

const allowedFields = new Set<string>([
  ...LOE_REQUIRED_TEXT,
  ...LOE_OPTIONAL_TEXT,
  ...LOE_MULTI_SELECT,
  ...LOE_REQUIRED_SELECTIONS,
  ...LOE_OPTIONAL_SELECTIONS,
  ...LOE_AFFIRMATIONS,
]);

export function validateLoeParticulars(
  input: unknown,
): LoeValidationResult {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    (
      Object.getPrototypeOf(input) !== Object.prototype &&
      Object.getPrototypeOf(input) !== null
    )
  ) {
    return {
      ok: false,
      issues: [{ field: "body", code: "INVALID_BODY" }],
    };
  }

  const raw = input as Record<string, unknown>;

  const issues: LoeValidationIssue[] = [];

  const values: Record<
    string,
    string | string[] | boolean
  > = {};

  function issue(field: string, code: string) {
    issues.push({ field, code });
  }

  for (const key of Object.keys(raw)) {
    if (!allowedFields.has(key)) {
      issue(key, "UNKNOWN_FIELD");
    }
  }

  for (const key of [
    ...LOE_REQUIRED_TEXT,
    ...LOE_OPTIONAL_TEXT,
  ]) {
    const required = (
      LOE_REQUIRED_TEXT as readonly string[]
    ).includes(key);

    const value = raw[key];

    if (value === undefined || value === "") {
      if (required) issue(key, "REQUIRED");
      continue;
    }

    if (typeof value !== "string") {
      issue(key, "INVALID_TYPE");
      continue;
    }

    const text = value.trim();

    if (!text) {
      if (required) issue(key, "REQUIRED");
      continue;
    }

    const maximum = [
      "mission",
      "intention",
      "additional",
    ].includes(key) ? 8000 : 500;

    if (text.length > maximum) {
      issue(key, "TOO_LONG");
      continue;
    }

    values[key] = text;
  }

  for (const key of LOE_MULTI_SELECT) {
    const rawValue = raw[key];

    if (
      typeof rawValue !== "string" ||
      !rawValue.trim()
    ) {
      issue(key, "REQUIRED_SELECTION");
      continue;
    }

    const selections = rawValue.split("|");

    const options: readonly string[] = LOE_CHOICES[key];

    if (
      selections.length !== new Set(selections).size ||
      selections.some(code => !options.includes(code))
    ) {
      issue(key, "INVALID_SELECTION");
      continue;
    }

    values[key] = selections;
  }

  for (const key of [
    ...LOE_REQUIRED_SELECTIONS,
    ...LOE_OPTIONAL_SELECTIONS,
  ]) {
    const required = (
      LOE_REQUIRED_SELECTIONS as readonly string[]
    ).includes(key);

    const value = raw[key];

    if (value === undefined || value === "") {
      if (required) issue(key, "REQUIRED_SELECTION");
      continue;
    }

    const options: readonly string[] = LOE_CHOICES[key];

    if (
      typeof value !== "string" ||
      !options.includes(value)
    ) {
      issue(key, "INVALID_SELECTION");
      continue;
    }

    values[key] = value;
  }

  if (
    typeof values.email === "string" &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)
  ) {
    issue("email", "INVALID_EMAIL");
  }

  if (typeof values.quantity === "string") {
    if (
      !/^\d+(?:\.\d+)?$/.test(values.quantity) ||
      !Number.isFinite(Number(values.quantity)) ||
      Number(values.quantity) <= 0
    ) {
      issue("quantity", "INVALID_QUANTITY");
    }
  }

  const services =
    values.classification === "SERVICES_ONLY";

  if (services) {
    for (const key of [
      "quantity",
      "origin",
      "location",
      "supply",
    ]) {
      if (values[key] !== undefined) {
        issue(key, "NOT_APPLICABLE");
      }
    }

    if (values.valuationStatus !== "NOT_APPLICABLE") {
      issue("valuationStatus", "SERVICES_ONLY");
    }
  } else if (
    values.valuationStatus === "NOT_APPLICABLE"
  ) {
    issue("valuationStatus", "INVALID_CONTEXT");
  }

  if (
    values.valuation !== undefined &&
    values.valuationStatus !== "YES"
  ) {
    issue("valuation", "INVALID_CONTEXT");
  }

  for (const key of LOE_AFFIRMATIONS) {
    if (raw[key] !== "true") {
      issue(key, "AFFIRMATION_REQUIRED");
    } else {
      values[key] = true;
    }
  }

  if (issues.length) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    particulars: values,
  };
}
