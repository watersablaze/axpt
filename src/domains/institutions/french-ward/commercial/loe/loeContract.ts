/**
 * French-Ward supply-side Letter of Expression.
 *
 * Pure logical contract.
 * No persistence, grants or credential issuance.
 */

export const LOE_INSTRUMENT = {
  reference: "french-ward:loe-intake:v1",
  edition: 1,
  declarationVersion: "FW-LOE-ETHICAL-2026-V2",
  language: "en",
  commercialSide: "SUPPLY",
} as const;

export const LOE_PROPOSED_AUTHORITY = {
  accessScope: "LOE_INTAKE_ACCESS",
  governingAction: "SEND_LOE",
} as const;

export const LOE_ARTICLES = [
  "INSTITUTION_REPRESENTATION",
  "PURPOSE_INTENTION",
  "RESOURCES_SUPPLY",
  "OWNERSHIP_DOCUMENTS",
  "COMMERCIAL_READINESS",
  "FINAL_REGISTER",
] as const;

export const LOE_CHOICES = {
  authority: [
    "REPRESENT",
    "NEGOTIATE",
    "SIGN",
  ],
  objectives: [
    "MARKETS",
    "CONTINUITY",
    "LOCAL_DEVELOPMENT",
    "PRODUCTION",
    "OTHER",
  ],
  capacity: [
    "OWNER",
    "PRODUCER",
    "SUPPLIER",
    "PROCESSOR",
    "REPRESENTATIVE",
    "OTHER",
  ],
  classification: [
    "ROUGH",
    "POLISHED",
    "LAB_GROWN",
    "OTHER_NATURAL_RESOURCE",
    "TO_CONFIRM",
    "SERVICES_ONLY",
  ],
  supply: [
    "NOW",
    "UPON_AGREEMENT",
    "CONTINUING",
    "DISCUSS",
  ],
  ownership: [
    "OWN",
    "AUTHORIZED",
    "PROCESSING",
    "DISCUSS",
  ],
  documents: [
    "REGISTRATION",
    "AUTHORITY",
    "LICENCE",
    "OWNERSHIP",
    "CUSTODY",
    "CERTIFICATES",
    "EXPORT",
    "PREPARING",
    "TO_CONFIRM",
  ],
  readiness: [
    "READY",
    "PREPARING_RESOURCES",
    "PREPARING_DOCUMENTS",
    "PREPARING",
  ],
  valuationStatus: [
    "YES",
    "PREPARING",
    "NOT_YET",
    "NOT_APPLICABLE",
  ],
} as const;

export const LOE_AFFIRMATIONS = [
  "ethicalAffirmation",
  "accuracyAffirmation",
  "nonBindingAffirmation",
] as const;

export const LOE_REQUIRED_TEXT = [
  "legalName",
  "jurisdiction",
  "representative",
  "position",
  "email",
  "mission",
] as const;

export const LOE_OPTIONAL_TEXT = [
  "registration",
  "telephone",
  "intention",
  "quantity",
  "origin",
  "location",
  "valuation",
  "additional",
] as const;

export const LOE_MULTI_SELECT = [
  "authority",
  "objectives",
  "capacity",
  "documents",
] as const;

export const LOE_REQUIRED_SELECTIONS = [
  "classification",
  "ownership",
  "readiness",
  "valuationStatus",
] as const;

export const LOE_OPTIONAL_SELECTIONS = [
  "supply",
] as const;

/**
 * Server-resolved institutional binding.
 * Never accepted from the submitted particulars.
 */
export type LoeInstitutionBinding = Readonly<{
  institutionId: string;
  institutionName: string;
  invitationId: string;
  grantId: string;
  recipientUserId: string;
  recipientEmail: string;
  coordinationReference: string;
}>;

export type LoeDeclarationSnapshot = Readonly<{
  version: typeof LOE_INSTRUMENT.declarationVersion;
  language: typeof LOE_INSTRUMENT.language;
  title: string;
  paragraphs: readonly string[];
  affirmations: Readonly<Record<
    typeof LOE_AFFIRMATIONS[number],
    string
  >>;
}>;

export type LoeValidatedParticulars =
  Readonly<Record<
    string,
    string | readonly string[] | boolean
  >>;

export type LoeValidationIssue = Readonly<{
  field: string;
  code: string;
}>;

export type LoeValidationResult =
  | {
      ok: true;
      particulars: LoeValidatedParticulars;
    }
  | {
      ok: false;
      issues: readonly LoeValidationIssue[];
    };
