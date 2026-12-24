import type { InstitutionalDocumentaryRecord } from "./institutionalDocumentaryProjection";

/**
 * Presentation-only projection.
 *
 * Inputs must originate from independently qualified,
 * appropriately scoped institutional data sources.
 *
 * This module neither determines nor grants access.
 */

export type InstitutionalRelationshipProjectionInput = {
  institution: string;
  membershipStanding: string | null;
  institutionalQualification: string | null;
  representative: {
    name: string;
    capacity: string;
  } | null;
  foundationalRecognition: {
    edition: string;
    acknowledged: number;
  } | null;
  expressions: readonly InstitutionalDocumentaryRecord[] | null;
  correspondence: readonly string[] | null;
  commercialPreparation: readonly string[] | null;
  chamberStanding:
    | "dormant"
    | "qualification"
    | "activated"
    | null;
};

export function projectInstitutionalRelationship(
  input: InstitutionalRelationshipProjectionInput,
): InstitutionalRelationshipProjectionInput {
  return {
    institution: input.institution,
    membershipStanding: input.membershipStanding,
    institutionalQualification:
      input.institutionalQualification,
    representative: input.representative === null
      ? null
      : {
          name: input.representative.name,
          capacity: input.representative.capacity,
        },
    foundationalRecognition:
      input.foundationalRecognition === null
        ? null
        : {
            edition: input.foundationalRecognition.edition,
            acknowledged:
              input.foundationalRecognition.acknowledged,
          },
    expressions: input.expressions === null
      ? null
      : input.expressions.map(record => ({
          reference: record.reference,
          standing: record.standing,
          submittedBy: record.submittedBy,
        })),
    correspondence: input.correspondence === null
      ? null
      : [...input.correspondence],
    commercialPreparation:
      input.commercialPreparation === null
        ? null
        : [...input.commercialPreparation],
    chamberStanding: input.chamberStanding,
  };
}
