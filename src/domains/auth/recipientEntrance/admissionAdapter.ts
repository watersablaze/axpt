import "server-only";

import { Prisma } from "@prisma/client";

import { prisma } from "@/infrastructure/db/prisma";
import { SIGNING_SECRET } from "@/infrastructure/env/secrets";

import {
  buildAdmissionCounters,
  counterAllowsAdmission,
  type AdmissionCounter,
} from "./admissionPolicy";

type AdmissionTransactionClient = Pick<
  typeof prisma,
  "$queryRaw"
>;

async function incrementCounter(
  tx: AdmissionTransactionClient,
  counter: AdmissionCounter,
): Promise<number> {
  const rows = await tx.$queryRaw<
    Array<{ requestCount: number }>
  >`
    INSERT INTO "RecipientEntranceRequestWindow" (
      "scope",
      "subjectHash",
      "windowStartedAt",
      "requestCount",
      "expiresAt"
    )
    VALUES (
      ${counter.scope},
      ${counter.subjectHash},
      ${counter.windowStartedAt},
      1,
      ${counter.expiresAt}
    )
    ON CONFLICT (
      "scope",
      "subjectHash",
      "windowStartedAt"
    )
    DO UPDATE SET
      "requestCount" = LEAST(
        "RecipientEntranceRequestWindow"."requestCount" + 1,
        ${counter.limit + 1}
      )
    RETURNING "requestCount"
  `;

  if (rows.length !== 1) {
    throw new Error(
      "INVALID_ADMISSION_COUNTER_CARDINALITY",
    );
  }

  return rows[0].requestCount;
}

export async function admitRecipientRecoveryRequest(
  input: {
    email: string;
    destination: string;
    requestOrigin: string;
    now: Date;
  },
): Promise<boolean> {
  try {
    /*
     * The server establishes the accounting time.
     * A caller cannot choose an earlier window.
     */
    const counters = buildAdmissionCounters(
      SIGNING_SECRET,
      {
        email: input.email,
        requestOrigin: input.requestOrigin,
        now: new Date(),
      },
    );

    if (!counters) return false;

    return await prisma.$transaction(
      async (tx: AdmissionTransactionClient) => {
        const network = counters[0];
        const email = counters[1];

        const networkCount =
          await incrementCounter(tx, network);

        if (!counterAllowsAdmission(
          networkCount,
          network.limit,
        )) {
          /*
           * Return normally to commit the
           * saturated network counter.
           */
          return false;
        }

        const emailCount =
          await incrementCounter(tx, email);

        /*
         * Both increments commit even when
         * email admission is denied.
         */
        return counterAllowsAdmission(
          emailCount,
          email.limit,
        );
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 5000,
        timeout: 10000,
      },
    );
  } catch {
    return false;
  }
}

/*
 * Bounded retirement primitive.
 *
 * Not exposed as a public route.
 * Scheduling remains an operational obligation.
 */
export async function retireExpiredAdmissionWindows(
  requestedBatch = 500,
): Promise<number> {
  if (
    !Number.isSafeInteger(requestedBatch) ||
    requestedBatch < 1 ||
    requestedBatch > 1000
  ) {
    throw new Error("INVALID_ADMISSION_RETIREMENT_BATCH");
  }

  const now = new Date();

  return prisma.$executeRaw`
    DELETE FROM "RecipientEntranceRequestWindow" AS target
    USING (
      SELECT
        "scope",
        "subjectHash",
        "windowStartedAt"
      FROM "RecipientEntranceRequestWindow"
      WHERE "expiresAt" <= ${now}
      ORDER BY "expiresAt"
      LIMIT ${requestedBatch}
      FOR UPDATE SKIP LOCKED
    ) AS expired
    WHERE target."scope" = expired."scope"
      AND target."subjectHash" = expired."subjectHash"
      AND target."windowStartedAt" =
        expired."windowStartedAt"
      AND target."expiresAt" <= ${now}
  `;
}
