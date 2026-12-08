import { invitationFields, validateInvitation } from "../atelier/correspondence";

export const chamberEntrancePath = "/login?next=%2Fchambers%2Fkomaas";
export const chamberEntrance = "https://www.axpt.io" + chamberEntrancePath;
export const chamberDraftFields = {
  subject: invitationFields.subject,
  salutation: invitationFields.salutation,
  message: invitationFields.message,
  closing: invitationFields.closing,
  signature: invitationFields.signature,
};
export type ChamberDraft = Record<keyof typeof chamberDraftFields, string>;
export type ChamberPerson = "komana" | "jamal";

export function defaultChamberDraft(person: ChamberPerson): ChamberDraft {
  return {
    subject: "An invitation to enter your AXPT Coordination Chamber",
    salutation: person === "komana" ? "Your Majesty, King Komana," : "Dear Jamal,",
    message: person === "komana"
      ? "It is my honor to welcome you to the Komaas Coordination Chamber, a dedicated space for the work we carry together. Your personal entrance is ready whenever you are."
      : "I invite you to enter the Komaas Coordination Chamber. Your personal entrance is ready for our continuing work with the Komaas Network.",
    closing: person === "komana" ? "With respect and warm regards," : "With appreciation,",
    signature: "AXPT Executive Coordination",
  };
}

export function parseChamberDraft(input: unknown): ChamberDraft {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid invitation draft");
  const row = input as Record<string, unknown>;
  const keys = Object.keys(chamberDraftFields) as (keyof ChamberDraft)[];
  if (Object.keys(row).length !== keys.length || keys.some(key => {
    const value = row[key];
    return typeof value !== "string" || value.length > chamberDraftFields[key];
  })) throw new Error("Invalid invitation draft");
  validateInvitation(row as ChamberDraft);
  return Object.fromEntries(keys.map(key => [key, (row[key] as string).trim()])) as ChamberDraft;
}

function lines(value: string) {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, character => entities[character]).replace(/\r\n?|\n/g, "<br>");
}

export function renderChamberInvitation(input: ChamberDraft) {
  const draft = parseChamberDraft(input);
  const signIn = "Sign in using the personal AXPT account that received this invitation. Your invitation is bound to that account.";
  const partnership = "Komaas Group of Companies and French-Ward, Inc.";
  return {
    subject: draft.subject,
    text: [draft.salutation, "An invitation to enter.\nKomaas Network · AXPT Coordination Chamber", draft.message,
      "Enter your Chamber\n" + chamberEntrance, signIn, draft.closing + "\n" + draft.signature,
      "Institutional partnership · " + partnership, "Powered by axpt.io"].join("\n\n"),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${lines(draft.subject)}</title></head>
<body style="margin:0;background:#e9e3d5;color:#20382e;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff8e9">
<tr><td style="padding:22px 26px;background:#18392d;color:#fff8e9;border-bottom:3px solid #b79a5c;font-size:14px;line-height:1.5">Komaas Network · AXPT Coordination Chamber</td></tr>
<tr><td style="padding:28px 26px;font-size:15px;line-height:1.6;overflow-wrap:anywhere">
<h1 style="font:normal 34px/1.12 Georgia,serif;color:#18392d;margin:0 0 22px">An invitation to enter.</h1>
<p>${lines(draft.salutation)}</p><p>${lines(draft.message)}</p>
<p style="margin:24px 0 14px"><a href="${chamberEntrance}" style="display:inline-block;padding:12px 18px;background:#214838;color:#fff8e9;border:1px solid #214838;text-decoration:none;border-radius:3px">Enter your Chamber</a></p>
<p style="font-size:13px">${signIn}</p><p>${lines(draft.closing)}<br>${lines(draft.signature)}</p>
</td></tr><tr><td style="padding:16px 26px;border-top:1px solid #c5ae7b;font-size:12px;line-height:1.5">
Institutional partnership · ${partnership}<br>Powered by <a style="color:#214838" href="https://www.axpt.io">axpt.io</a></td></tr>
</table></td></tr></table></body></html>`,
  };
}
