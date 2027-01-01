/**
 * Historical documentary presentation only.
 *
 * Inputs must be accepted submission records supplied
 * by a separately authorized, institution-scoped reader.
 *
 * No identity verification, current representation,
 * institutional qualification or access is established here.
 */

export type InstitutionalDocumentaryRecord = Readonly<{
  reference: string;
  standing: string;
  submittedBy: string;
}>;

export type AcceptedDocumentarySource = Readonly<{
  reference: string;
  particulars: unknown;
}>;

export function projectAcceptedInstitutionalDocument(
  source: AcceptedDocumentarySource,
): InstitutionalDocumentaryRecord {
  const particulars = source.particulars;

  let declaredName: string | null = null;

  if (
    particulars !== null &&
    typeof particulars === "object" &&
    !Array.isArray(particulars) &&
    Object.hasOwn(particulars, "representative")
  ) {
    const value = (
      particulars as Record<string, unknown>
    ).representative;

    if (
      typeof value === "string" &&
      value.trim().length > 0 &&
      value.length <= 500 &&
      !/[\u0000-\u001f\u007f]/.test(value)
    ) {
      declaredName = value.trim();
    }
  }

  return {
    reference: source.reference,
    standing: "Received for review",
    submittedBy:
      declaredName === null
        ? "Historical declared name unavailable"
        : declaredName + " (as declared)",
  };
}

export function projectInstitutionalDocumentaryHistory(
  sources: readonly AcceptedDocumentarySource[] | null,
): readonly InstitutionalDocumentaryRecord[] | null {
  if (sources === null) return null;

  return sources.map(
    projectAcceptedInstitutionalDocument,
  );
}
