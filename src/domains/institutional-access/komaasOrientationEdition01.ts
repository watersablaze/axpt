/** Edition-specific documentary viewing only: not a Chamber or commercial grant. */
export const KOMAAS_ORIENTATION_EDITION_01 = {
  scope: "SUPPORTING_DOCUMENT_VIEW",
  action: "VIEW",
  resourceReference: "KOMAAS-CONSORTIUM-ORIENTATION-EDITION-01",
  resourceVersion: 1,
} as const;
export const KOMAAS_ORIENTATION_PATH = "/orientation/komaas";
export const KOMAAS_ORIENTATION_LOGIN =
  "/login?next=" + encodeURIComponent(KOMAAS_ORIENTATION_PATH);
