/**
 * French-Ward LOE presentation identity.
 * Not an access grant, registered instrument or issuance authority.
 */

export const FRENCH_WARD_LOE_PRESENTATION = {
  reference: "french-ward:loe-intake:v1",
  version: 1,
  issuer: "French-Ward, Inc.",
  label: "Letter of Expression",
  route: "/french-ward/loe-intake",
  posture: "DEVELOPMENT_ONLY",
} as const;

export type LoePresentationContext = Readonly<{
  id: string;
  organization: string;
  commodity: string;
  coordinationSource: string;
  partnership?: string;
  indicatedQuantity?: number;
}>;
