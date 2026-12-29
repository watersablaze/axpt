import { createHmac } from "node:crypto";

export const RECIPIENT_ADMISSION_WINDOW_MS =
  15 * 60 * 1000;

export const RECIPIENT_ADMISSION_RETENTION_MS =
  24 * 60 * 60 * 1000;

export const RECIPIENT_ADMISSION_LIMITS = {
  EMAIL: 3,
  NETWORK: 20,
} as const;

export type AdmissionScope =
  keyof typeof RECIPIENT_ADMISSION_LIMITS;

export type AdmissionCounter = {
  scope: AdmissionScope;
  subjectHash: string;
  windowStartedAt: Date;
  expiresAt: Date;
  limit: number;
};

export function hashAdmissionSubject(
  rootSecret: Uint8Array,
  scope: AdmissionScope,
  subject: string,
): string {
  if (rootSecret.byteLength < 32) {
    throw new Error("INVALID_ADMISSION_SIGNING_SECRET");
  }

  const key = createHmac("sha256", rootSecret)
    .update("axpt:recipient-admission:key:v1")
    .digest();

  return createHmac("sha256", key)
    .update(scope)
    .update("\0")
    .update(subject)
    .digest("hex");
}

export function buildAdmissionCounters(
  rootSecret: Uint8Array,
  input: {
    email: string;
    requestOrigin: string;
    now: Date;
  },
): AdmissionCounter[] | null {
  const time = input.now.getTime();

  if (
    !Number.isFinite(time) ||
    !input.requestOrigin ||
    input.requestOrigin.length > 256 ||
    input.email.length > 254
  ) {
    return null;
  }

  const windowStartedAt = new Date(
    Math.floor(
      time / RECIPIENT_ADMISSION_WINDOW_MS,
    ) * RECIPIENT_ADMISSION_WINDOW_MS,
  );

  const expiresAt = new Date(
    windowStartedAt.getTime() +
      RECIPIENT_ADMISSION_WINDOW_MS +
      RECIPIENT_ADMISSION_RETENTION_MS,
  );

  const email =
    input.email.trim().toLowerCase();

  const makeCounter = (
    scope: AdmissionScope,
    subject: string,
  ): AdmissionCounter => ({
    scope,
    subjectHash: hashAdmissionSubject(
      rootSecret,
      scope,
      subject,
    ),
    windowStartedAt,
    expiresAt,
    limit: RECIPIENT_ADMISSION_LIMITS[scope],
  });

  /*
   * Network admission is evaluated first.
   * A saturated network must not generate
   * unlimited new email counter records.
   */
  return [
    makeCounter("NETWORK", input.requestOrigin),
    makeCounter(
      "EMAIL",
      email || "[invalid-email]",
    ),
  ];
}

export function counterAllowsAdmission(
  count: number,
  limit: number,
): boolean {
  return (
    Number.isSafeInteger(count) &&
    count > 0 &&
    count <= limit
  );
}
