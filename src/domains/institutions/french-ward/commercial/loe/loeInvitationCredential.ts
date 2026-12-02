import { createHmac } from "node:crypto";

export function deriveLoeInvitationCredential(invitationId: string): string {
  const key = process.env.FW_LOE_CREDENTIAL_KEY ?? "";
  if (!/^[0-9a-fA-F]{64}$/.test(key) || !/^[a-f0-9-]{36}$/i.test(invitationId)) {
    throw new Error("LOE_CREDENTIAL_CONFIGURATION_UNQUALIFIED");
  }
  return createHmac("sha256", Buffer.from(key, "hex"))
    .update("FW_LOE_INVITATION_CREDENTIAL_V1\0" + invitationId, "utf8")
    .digest("base64url");
}
