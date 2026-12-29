export type RelationshipContribution = {
  id: string;
  authorName: string;
  capacity: string;
  text: string;
  occurredAt: string;
};

export function parseContributionText(value: unknown): string {
  if (typeof value !== "string" ||
      !value.trim() || value.length > 3000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw Error("RELATIONSHIP_CONTRIBUTION_INVALID");
  }
  return value.trim();
}
