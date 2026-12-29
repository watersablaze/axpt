import "server-only";

import type {
  AdministrativeIssuanceAuthority,
} from "./administrativeIssuanceAuthority";

import { prisma } from "@/infrastructure/db/prisma";

import {
  KOMAAS_FOUNDATIONAL,
} from "@/domains/instruments/access/komaasFoundationalParticipation";

import {
  issueRecipientEntrance,
} from "./authentication";

import {
  createKomaasPersonalEntranceAdapters,
} from "./transactionalAdapter";

import {
  deliverRecipientEntrance,
  recipientEntranceTransportReady,
} from "./correspondenceAdapter";

import {
  createExactChallengeRetirement,
} from "./challengeRetirement";

import {
  KOMAAS_PERSONAL_DESTINATION,
  resolveKomaasPersonalFoundationAuthority,
} from "./komaasPersonalFoundationAuthority";

export type PersonalDispatchOutcome =
  | "DISABLED"
  | "TRANSPORT_UNAVAILABLE"
  | "STANDING_UNAVAILABLE"
  | "ISSUANCE_DECLINED"
  | "PROVIDER_ACCEPTED"
  | "DELIVERY_FAILED"
  | "DELIVERY_UNKNOWN"
  | "RETIREMENT_UNCONFIRMED";

export async function dispatchKomaasPersonalEntrance(
  input: {
    confirmAdministrativeAuthority: () => Promise<boolean>;
    administrativeAuthority: AdministrativeIssuanceAuthority;
  },
): Promise<PersonalDispatchOutcome> {
  if (
    process.env.KOMAAS_PERSONAL_RECIPIENT_ENTRANCE_ENABLED
      !== "true"
  ) {
    return "DISABLED";
  }

  if (!(await input.confirmAdministrativeAuthority())) {
    return "ISSUANCE_DECLINED";
  }

  if (!recipientEntranceTransportReady()) {
    return "TRANSPORT_UNAVAILABLE";
  }

  const target = KOMAAS_FOUNDATIONAL.recipients.komana;
  const now = new Date();

  const standing =
    await resolveKomaasPersonalFoundationAuthority(
      prisma,
      {
        userId: target.id,
        email: target.email,
        destination: KOMAAS_PERSONAL_DESTINATION,
        now,
      },
    );

  if (!standing) {
    return "STANDING_UNAVAILABLE";
  }

  const adapters = createKomaasPersonalEntranceAdapters(
    {},
    input.administrativeAuthority,
  );

  const issued = await issueRecipientEntrance(
    {
      resolveEligibleRecipient:
        adapters.issuance.resolveEligibleRecipient,

      async claimChallenge(claim) {
        if (
          claim.userId !== target.id ||
          claim.recipientEmail !== target.email ||
          claim.destination !== KOMAAS_PERSONAL_DESTINATION ||
          !(await input.confirmAdministrativeAuthority())
        ) {
          return false;
        }

        return adapters.issuance.claimChallenge(claim);
      },
    },
    {
      email: target.email,
      destination: KOMAAS_PERSONAL_DESTINATION,
      now,
    },
  );

  if (!issued) {
    return "ISSUANCE_DECLINED";
  }

  const retire = createExactChallengeRetirement(
    args => prisma.recipientEntranceChallenge.updateMany(args),
  );

  async function retireIssued():
    Promise<PersonalDispatchOutcome> {
    try {
      const retired = await retire({
        credential: issued!.credential,
        email: issued!.recipientEmail,
        destination: KOMAAS_PERSONAL_DESTINATION,
        now: new Date(),
      });

      return retired
        ? "DELIVERY_FAILED"
        : "RETIREMENT_UNCONFIRMED";
    } catch {
      return "RETIREMENT_UNCONFIRMED";
    }
  }

  if (!(await input.confirmAdministrativeAuthority())) {
    return retireIssued();
  }

  const outcome = await deliverRecipientEntrance({
    email: issued.recipientEmail,
    credential: issued.credential,
    expiresAt: issued.expiresAt,
  });

  switch (outcome) {
    case "accepted":
      return "PROVIDER_ACCEPTED";

    case "failed":
      return retireIssued();

    case "unknown":
      return "DELIVERY_UNKNOWN";
  }
}
