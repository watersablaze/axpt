export const deliveredCredentialLifetime = 900;

export function validDeliveredReference(value: unknown): value is string {
  return typeof value === "string" &&
    /^LOE-[a-f0-9-]{36}$/i.test(value);
}

export function validDeliveredCredential(value: unknown): value is string {
  return typeof value === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function deliveredCredentialCookie(reference: string) {
  if (!validDeliveredReference(reference)) throw Error("INVALID_INVITATION");
  return "__Secure-axpt-loe-" + reference;
}

export function deliveredCredentialPath(reference: string) {
  if (!validDeliveredReference(reference)) throw Error("INVALID_INVITATION");
  return "/french-ward/loe-intake/" + reference;
}

export function deliveredCredentialOptions(reference: string) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "strict" as const,
    path: deliveredCredentialPath(reference),
    maxAge: deliveredCredentialLifetime,
  };
}

export function deliveredInvitationLink(url: string, credential: string) {
  const target = new URL(url);
  const reference = target.pathname.split("/").pop();
  if (target.origin !== "https://www.axpt.io" ||
      target.username || target.password ||
      target.search || target.hash ||
      !validDeliveredReference(reference) ||
      target.pathname !== deliveredCredentialPath(reference) ||
      !validDeliveredCredential(credential))
    throw Error("INVALID_INVITATION_DELIVERY");
  return target.origin + target.pathname +
    "/reception#credential=" + credential;
}
