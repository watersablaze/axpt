import "server-only";

import {
  issuedStudioProfile04,
} from "../../institutions/french-ward/profileEdition04/studioPublication";

import {
  createProfileRecipientAuthority,
} from "./profileAuthority";

export const resolveProfileRecipientAuthority =
  createProfileRecipientAuthority(
    async (client) => {
      const publication =
        await issuedStudioProfile04(client);

      return publication !== null;
    },
  );
