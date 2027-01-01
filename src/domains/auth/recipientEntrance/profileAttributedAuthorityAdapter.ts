import "server-only";

import {
  issuedStudioProfile04,
} from "../../institutions/french-ward/profileEdition04/studioPublication";

import {
  createAttributedProfileRecipientAuthority,
} from "./profileAttributedAuthority";

export const resolveAttributedProfileRecipientAuthority =
  createAttributedProfileRecipientAuthority(
    async client => issuedStudioProfile04(client),
  );
