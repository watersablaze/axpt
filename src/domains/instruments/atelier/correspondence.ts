export type InvitationDraft = {
  subject: string;
  salutation: string;
  message: string;
  closing: string;
  signature: string;
};

export type InvitationEdition = { title: string; reference: string; number: number; entrance: string };

export const invitationFields = {
  subject: 160, salutation: 180, message: 3000, closing: 120, signature: 300,
} as const;

export function validateInvitation(draft: InvitationDraft) {
  for (const field of Object.keys(invitationFields) as (keyof InvitationDraft)[]) {
    if (!draft[field].trim() || draft[field].length > invitationFields[field]) throw new Error("Invalid invitation draft");
  }
  if (/[\x00-\x1f\x7f]/.test(draft.subject)) throw new Error("Invalid invitation subject");
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function renderInvitation(draft: InvitationDraft, edition: InvitationEdition) {
  const editionLabel = `Edition ${String(edition.number).padStart(2, "0")}`;
  const signIn = "Sign in with the email address that received this invitation.";
  const details = `${edition.reference} · ${editionLabel}`;
  const lines = (value: string) => escapeHtml(value).replace(/\r\n|\r|\n/g, "<br>");
  return {
    subject: draft.subject.trim(),
    text: [draft.salutation, draft.message, `${edition.title}\n${details}`, `${signIn}\n${edition.entrance}`, `${draft.closing}\n${draft.signature}`].join("\n\n"),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(draft.subject)}</title></head>
<body style="margin:0;background:#eae8e2;color:#2e3d45;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 10px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#f8f6f0">
<tr><td style="background:#142434;color:#f4efe5;padding:19px 27px"><div style="font:19px Georgia,serif;letter-spacing:2px">AXPT</div><div style="font-size:10px;letter-spacing:1.5px;color:#c7b28c;margin-top:5px">INSTITUTIONAL CORRESPONDENCE</div></td></tr>
<tr><td style="padding:24px 27px;font-size:15px;line-height:1.55;overflow-wrap:anywhere">
<p style="margin:0 0 12px">${lines(draft.salutation)}</p><p style="margin:0 0 20px">${lines(draft.message)}</p>
<h1 style="font:27px Georgia,serif;color:#192b3a;margin:0 0 6px">${escapeHtml(edition.title)}</h1><p style="margin:0 0 16px;color:#705c3a">${escapeHtml(details)}</p>
<p><a href="${escapeHtml(edition.entrance)}" style="display:inline-block;background:#213c53;color:white;padding:12px 18px;text-decoration:none;border-radius:3px">Open secure review</a></p>
<p style="font-size:13px">${signIn}</p><p>${lines(draft.closing)}<br>${lines(draft.signature)}</p>
</td></tr></table></td></tr></table></body></html>`,
  };
}
