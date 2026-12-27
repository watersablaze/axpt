import {
  hashRecipientEntranceCredential,
  isRecipientEntranceCredential,
  RECIPIENT_ENTRANCE_POLICY,
} from "./credential";

import {
  resolveRecipientEntranceDestination,
} from "./destination";

type RetirementInput = {
  credential: string;
  email: string;
  destination: string;
  now: Date;
};

type RetirementCondition = {
  credentialHash: string;
  policy: string;
  recipientEmail: string;
  destination: string;
  consumedAt: null;
  revokedAt: null;
  sessionId: null;
};

export function createExactChallengeRetirement(
  update: (input: {
    where: RetirementCondition;
    data: { revokedAt: Date };
  }) => Promise<{ count: number }>,
) {
  return async function retireUndelivered(
    input: RetirementInput,
  ): Promise<boolean> {
    if (
      !isRecipientEntranceCredential(input.credential) ||
      !Number.isFinite(input.now.getTime()) ||
      resolveRecipientEntranceDestination(
        input.destination,
      ) !== input.destination ||
      !input.email ||
      input.email !== input.email.trim().toLowerCase()
    ) {
      return false;
    }

    const result = await update({
      where: {
        credentialHash:
          hashRecipientEntranceCredential(
            input.credential,
          ),
        policy: RECIPIENT_ENTRANCE_POLICY,
        recipientEmail: input.email,
        destination: input.destination,
        consumedAt: null,
        revokedAt: null,
        sessionId: null,
      },
      data: {
        revokedAt: input.now,
      },
    });

    if (result.count > 1) {
      throw new Error(
        "UNEXPECTED_CHALLENGE_RETIREMENT_CARDINALITY",
      );
    }

    return result.count === 1;
  };
}
