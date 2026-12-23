// This stream is exclusively readable through readReceptionDiagnostics.
// Apply before ordering, pagination, projection or aggregation, not to results.
export const generalDomainEventWhere = {
  streamType: { not: "DOCUMENT_RECEPTION_DIAGNOSTIC" },
} as const;
