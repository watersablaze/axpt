import { invitationFields, validateInvitation, type InvitationDraft } from "../../../../instruments/atelier/correspondence";

export type { InvitationDraft };
export const loeMailFields = invitationFields;
export const defaultLoeDraft: InvitationDraft = {
  subject: "French-Ward Letter of Expression invitation",
  salutation: "Dear recipient,",
  message: "You have been invited to submit a Letter of Expression to French-Ward.",
  closing: "Respectfully,",
  signature: "French-Ward, Inc.",
};

export function parseLoeDraft(input: unknown): InvitationDraft {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Invalid correspondence");
  const row = input as Record<string, unknown>;
  const keys = Object.keys(loeMailFields) as (keyof InvitationDraft)[];
  if (Object.keys(row).length !== keys.length || keys.some(key => typeof row[key] !== "string")) throw Error("Invalid correspondence");
  const draft = row as InvitationDraft;
  validateInvitation(draft);
  return draft;
}

export function loeCorrespondence(draft: InvitationDraft, invitation?: { url: string; credential: string }) {
  return {
    subject: draft.subject.trim(),
    text: [
      draft.salutation, draft.message,
      "Sign in with the AXPT account for the email address that received this invitation.",
      invitation ? invitation.url : "[Secure invitation link added at issuance]",
      invitation ? "Enter this private invitation credential on the page: " + invitation.credential : "[Private credential added at issuance]",
      draft.closing, draft.signature,
    ].join("\n\n"),
  };
}
