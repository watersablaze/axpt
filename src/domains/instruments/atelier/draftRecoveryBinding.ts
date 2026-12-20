import { createHmac } from "node:crypto";

// A narrow, domain-separated key, not a bearer credential. The authenticated
// page supplies it only to the current administrator's browser memory.
export function draftRecoveryBinding(actor: { userId: string; sessionId?: string | null }, instrumentId: string,
  versionId: string, revision: number, digest: string, secret = process.env.LOG_SECRET) {
  if (!actor.sessionId || !secret?.trim() || secret.length < 16) return undefined;
  const material = secret;
  const scope = JSON.stringify(["AXPT_ATELIER_RECOVERY_V1", actor.userId, actor.sessionId, instrumentId, versionId]);
  const derive = (context: string) => createHmac("sha256", material).update(context).digest();
  return {
    slot: "axpt:atelier:draft:" + derive(scope + ":slot").toString("hex"),
    key: derive(JSON.stringify([scope, revision, digest, "aes-gcm"])).toString("base64"),
    revision,
  };
}
