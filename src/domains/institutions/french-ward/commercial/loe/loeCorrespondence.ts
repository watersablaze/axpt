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

export const openThresholdDraft: InvitationDraft = {
  subject: "A personal invitation to Eco-Nommo",
  salutation: "Dear Representative,",
  message: "It is with respect that we extend this personal invitation to the Eco-Nommo Foundational Manifesto. We invite you to encounter the principles that guide our shared work and, should they resonate with your intention, proceed to a Letter of Expression.",
  closing: "Respectfully,",
  signature: "Komaas · French-Ward Coordination",
};

export function openThresholdCorrespondence(draft: InvitationDraft, invitation: { url: string; credential: string }) {
  const text = loeCorrespondence(draft, invitation);
  const escape = (value: string) => value.replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!).replace(/\r\n?|\n/g, "<br>");
  const foot = "This invitation is addressed to you individually. Please keep it private. Acknowledgement is not a commercial or contractual commitment.";
  return {
    ...text,
    text: ["The Open Threshold", text.text, foot].join("\n\n"),
    html: `<div style="background:#ece8da;padding:20px;color:#163329"><div style="max-width:560px;margin:auto;background:#f7f3e9"><header style="background:#15362b;color:#f0e9d5;padding:26px"><p>KOMAAS × FRENCH-WARD</p><h1 style="font:36px Georgia,serif">The Open Threshold</h1></header><div style="padding:26px;font:17px/1.55 Georgia,serif"><p>${escape(draft.salutation)}</p><p>${escape(draft.message)}</p><p><a style="background:#173c2d;color:white;padding:12px 18px;display:inline-block" href="${escape(invitation.url)}">Open your secure invitation</a></p><p>Sign in with the AXPT account for the email address that received this invitation.</p><p>Private credential<br><code style="overflow-wrap:anywhere">${escape(invitation.credential)}</code></p><p>${escape(draft.closing)}<br>${escape(draft.signature)}</p><p style="font-size:14px">${foot}</p></div></div></div>`,
  };
}
