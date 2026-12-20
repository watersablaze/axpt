import { invitationFields, validateInvitation, type InvitationDraft } from "../../../../instruments/atelier/correspondence";

import { deliveredInvitationLink } from "./loeDeliveredCredential";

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

const escape = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

function paragraphs(lines: readonly string[]) {
  return lines.map(line => `<p style="overflow-wrap:anywhere;word-break:break-word">${escape(line).replace(/\r\n?|\n/g, "<br>")}</p>`).join("");
}

function receptionFrame(title: string, content: string) {
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"></head><body style="margin:0;background:#F5F2E8;color:#203B35"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 8px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;text-align:left"><tr><td style="background:#15382F;color:#F5F2E8;padding:24px;border-bottom:3px solid #B4A077"><div style="font:12px Arial,sans-serif;letter-spacing:2px">KOMAAS × FRENCH-WARD</div><h1 style="margin:12px 0 0;font:32px Georgia,serif">${escape(title)}</h1></td></tr><tr><td style="padding:12px 24px 24px;font:17px/1.55 Georgia,serif">${content}</td></tr></table></td></tr></table></body></html>`;
}

const invitationGuidance = "Sign in with the AXPT account for the email address that received this invitation.";
const invitationFoot = "This invitation is addressed to you individually. Please keep it private. Acknowledgement is not a commercial or contractual commitment.";

export const custodialPassageImage = "/eco-nommo/custodial-passage.png";

export function openThresholdCorrespondence(draft: InvitationDraft, invitation?: { url: string; credential: string }) {
  const emblem = invitation ? "https://www.axpt.io" + custodialPassageImage : custodialPassageImage;
  const receptionUrl = invitation
    ? deliveredInvitationLink(invitation.url, invitation.credential)
    : undefined;
  const link = invitation
    ? `<p><a style="display:inline-block;background:#15382F;color:#F5F2E8;padding:12px 18px" href="${escape(receptionUrl!)}">Open your secure invitation</a></p>`
    : "<p>Secure invitation link added at issuance</p>";
  return {
    subject: draft.subject.trim(),
    text: ["The Open Threshold", draft.salutation, draft.message, invitationGuidance,
      receptionUrl ?? "[Secure invitation link added at issuance]",
      invitation ? "If automatic reception is unavailable, use this private recovery credential: " + invitation.credential : "[Private credential added at issuance]",
      draft.closing, draft.signature, invitationFoot].join("\n\n"),
    html: receptionFrame("The Open Threshold", `<p><img src="${emblem}" width="480" height="320" alt="Two guardian pillars and two open doors framing a clear passage" style="display:block;width:100%;max-width:480px;height:auto;margin:auto"></p>` + paragraphs([draft.salutation, draft.message]) + link +
      paragraphs([invitationGuidance, invitation ? "Private recovery credential: " + invitation.credential : "Private credential added at issuance",
        draft.closing + "\n" + draft.signature, invitationFoot])),
  };
}

export function recipientExpressionCorrespondence(reference: string) {
  const lines = ["Your Expression has been received for institutional review.",
    "Submission reference: " + reference,
    "Receipt does not constitute institutional membership, commercial acceptance or contractual commitment."];
  return {
    subject: "Your Letter of Expression has been received",
    text: ["Komaas · French-Ward Coordination", ...lines].join("\n\n"),
    html: receptionFrame("Expression received", paragraphs(lines)),
  };
}

export function institutionalExpressionCorrespondence() {
  const url = "https://www.axpt.io/french-ward/home?module=loe";
  const message = "An Eco-Nommo Letter of Expression has been registered.";
  const foot = "This notification confirms receipt only.";
  return {
    subject: "Letter of Expression registered",
    text: [message, "Sign in to the governed AXPT environment: " + url, foot].join("\n\n"),
    html: receptionFrame("Expression registered", paragraphs([message]) +
      `<p><a href="${url}">Open governed AXPT workspace</a></p>` + paragraphs([foot])),
  };
}
