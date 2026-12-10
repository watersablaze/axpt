import { correspondenceKey, openCorrespondenceRecord, sealCorrespondenceRecord } from "../../../../instruments/atelier/correspondenceTransport";
import { parseLoeDraft, type InvitationDraft } from "./loeCorrespondence";

const context = "axpt-native-loe-correspondence-v1";

export function requireLoeCorrespondenceKey() {
  correspondenceKey(context);
}

export function sealLoeDraft(draft: InvitationDraft, invitationId: string) {
  return sealCorrespondenceRecord(parseLoeDraft(draft), "fw-loe-invite-" + invitationId, context);
}

export function recoverLoeDraft(metadata: unknown, invitationId: string) {
  requireLoeCorrespondenceKey();
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) throw Error("Invalid LOE issuance metadata");
  if ("sealedCorrespondence" in metadata) {
    return parseLoeDraft(openCorrespondenceRecord(metadata.sealedCorrespondence, "fw-loe-invite-" + invitationId, context));
  }
  // Invitations created before encrypted custody may contain a draft or use the original default copy.
  return "correspondence" in metadata ? parseLoeDraft(metadata.correspondence) : undefined;
}
