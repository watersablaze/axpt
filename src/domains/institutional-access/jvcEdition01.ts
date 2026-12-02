export const JVC_EDITION_01 = {
  scope: "SUPPORTING_DOCUMENT_VIEW",
  action: "VIEW",
  resourceReference: "JVC-PARTNER-REVIEW-2026-001",
  resourceVersion: 1,
} as const;

export const JVC_REVIEW_PATH = "/french-ward/jvc/edition-01";
export const JVC_LOGIN_PATH = "/login?next=" + encodeURIComponent(JVC_REVIEW_PATH);
