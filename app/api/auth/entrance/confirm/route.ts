import {
  integrateRecipientConfirmation,
} from "@/domains/auth/recipientEntrance/confirmationIntegration";

import {
  deniedConfirmationResponse,
} from "@/domains/auth/recipientEntrance/confirmationResponse";

import {
  createKomaasPersonalEntranceAdapters,
} from "@/domains/auth/recipientEntrance/transactionalAdapter";

import {
  redeemRecipientEntrance,
} from "@/domains/auth/recipientEntrance/authentication";

import {
  signRecipientSession,
} from "@/domains/auth/recipientEntrance/sessionSigning";

import {
  containRecipientSession,
} from "@/domains/auth/recipientEntrance/sessionContainment";

import { SIGNING_SECRET } from "@/infrastructure/env/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (
    process.env.KOMAAS_PERSONAL_RECIPIENT_ENTRANCE_ENABLED
      !== "true"
  ) {
    return deniedConfirmationResponse();
  }

  const adapters = createKomaasPersonalEntranceAdapters();

  const result = await integrateRecipientConfirmation(request, {
    redeem: credential =>
      redeemRecipientEntrance(adapters.redemption, {
        credential,
        now: new Date(),
      }),

    sign: session =>
      signRecipientSession(SIGNING_SECRET, session),

    invalidate: containRecipientSession,

    now: () => new Date(),
  });

  return result.response;
}
