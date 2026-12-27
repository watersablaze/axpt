import type { PrismaClient } from "@prisma/client";

import {
  KOMAAS_FOUNDATIONAL,
  resolveKomaasFoundationalParticipation,
} from "../../instruments/access/komaasFoundationalParticipation";

export const KOMAAS_PERSONAL_DESTINATION =
  "/chambers/komaas" as const;

export type PersonalFoundationReference = {
  invitationId: string;
  agreementSha256: string;
};

export type PersonalFoundationStanding =
  PersonalFoundationReference & {
    stage: "INVITED" | "ACKNOWLEDGED";
    destination: typeof KOMAAS_PERSONAL_DESTINATION;
  };

/**
 * Read-only projection of existing foundational standing.
 *
 * This is not authentication, a conventional Principal,
 * institutional delegation or commercial authorization.
 */
export async function resolveKomaasPersonalFoundationAuthority(
  client: Pick<PrismaClient, "domainEvent">,
  input: {
    userId: string;
    email: string;
    destination: string;
    now: Date;
  },
): Promise<PersonalFoundationStanding | null> {
  const recipient = KOMAAS_FOUNDATIONAL.recipients.komana;

  if (
    input.destination !== KOMAAS_PERSONAL_DESTINATION ||
    input.userId !== recipient.id ||
    input.email !== recipient.email ||
    !Number.isFinite(input.now.getTime())
  ) {
    return null;
  }

  const state = await resolveKomaasFoundationalParticipation({
    client,
    userId: input.userId,
    email: input.email,
    now: input.now,
  });

  if (
    (state.stage !== "INVITED" &&
      state.stage !== "ACKNOWLEDGED") ||
    !state.invitationId ||
    !state.agreementSha256
  ) {
    return null;
  }

  return {
    invitationId: state.invitationId,
    agreementSha256: state.agreementSha256,
    stage: state.stage,
    destination: KOMAAS_PERSONAL_DESTINATION,
  };
}

/**
 * Compare current native standing with an independently
 * established, trusted foundational reference.
 *
 * The expected reference must originate from persisted
 * server-side authority evidence, not requester input.
 */
export function matchesPersonalFoundationReference(
  current: PersonalFoundationStanding | null,
  expected: PersonalFoundationReference | null,
): boolean {
  return Boolean(
    current &&
    expected &&
    current.invitationId === expected.invitationId &&
    current.agreementSha256 === expected.agreementSha256
  );
}
