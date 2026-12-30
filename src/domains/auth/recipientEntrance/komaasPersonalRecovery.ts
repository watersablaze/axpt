import "server-only";

import { prisma } from "@/infrastructure/db/prisma";

import {
  createKomaasPersonalEntranceAdapters,
} from "./transactionalAdapter";

import {
  requestRecipientRecovery,
  RECIPIENT_RECOVERY_RESPONSE,
} from "./recovery";

import {
  admitRecipientRecoveryRequest,
} from "./admissionAdapter";

import {
  deliverRecipientEntrance,
  recipientEntranceTransportReady,
} from "./correspondenceAdapter";

import {
  createExactChallengeRetirement,
} from "./challengeRetirement";

import {
  KOMAAS_PERSONAL_DESTINATION,
} from "./komaasPersonalFoundationAuthority";

/**
 * Server-side orchestration only.
 * The calling infrastructure must independently establish
 * trusted request-origin evidence.
 */
export async function requestKomaasPersonalRecovery(input: {
  email: unknown;
  trustedRequestOrigin: string;
}) {
  if (
    process.env.KOMAAS_PERSONAL_RECIPIENT_ENTRANCE_ENABLED
      !== "true"
  ) {
    return RECIPIENT_RECOVERY_RESPONSE;
  }

  const adapters = createKomaasPersonalEntranceAdapters();

  return requestRecipientRecovery({
    admitRequest: admitRecipientRecoveryRequest,
    transportReady: recipientEntranceTransportReady,
    issuance: adapters.issuance,
    deliver: deliverRecipientEntrance,
    async retireUndelivered(input): Promise<void> {
      const retire = createExactChallengeRetirement(
        args => prisma.recipientEntranceChallenge.updateMany(args),
      );

      await retire(input);
    },
  }, {
    email: input.email,
    destination: KOMAAS_PERSONAL_DESTINATION,
    requestOrigin: input.trustedRequestOrigin,
    now: new Date(),
  });
}
