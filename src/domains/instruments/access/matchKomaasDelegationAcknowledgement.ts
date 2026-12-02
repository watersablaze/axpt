export const KOMAAS_DELEGATION_ACKNOWLEDGEMENT = {
  streamType: "InstrumentDelegation",
  eventType: "KOMAAS_DELEGATION_ACKNOWLEDGED",
  eventVersion: 1,
} as const;

type AcknowledgementEvent = {
  streamType: string;
  streamId: string;
  eventType: string;
  eventVersion: number;
  payload: unknown;
  metadata: unknown;
  occurredAt: Date;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Match server-recorded evidence for one previously qualified delegation. */
export function matchKomaasDelegationAcknowledgement(
  events: readonly AcknowledgementEvent[],
  delegation: { id: string; recipientUserId: string; issuedAt: Date },
  now: Date,
): boolean {
  if (events.length !== 1 || !delegation.id || !delegation.recipientUserId) return false;

  const event = events[0];
  const contract = KOMAAS_DELEGATION_ACKNOWLEDGEMENT;
  if (
    event.streamType !== contract.streamType ||
    event.streamId !== delegation.id ||
    event.eventType !== contract.eventType ||
    event.eventVersion !== contract.eventVersion
  ) return false;

  const { payload, metadata } = event;
  if (!isRecord(payload) || !isRecord(metadata)) return false;

  const sessionId = metadata.sessionId;
  const acknowledgedAt = event.occurredAt.getTime();
  const issuedAt = delegation.issuedAt.getTime();
  const checkedAt = now.getTime();

  return (
    payload.recipientUserId === delegation.recipientUserId &&
    metadata.actorUserId === delegation.recipientUserId &&
    typeof sessionId === "string" &&
    sessionId.length > 0 &&
    sessionId.trim() === sessionId &&
    Number.isFinite(acknowledgedAt) &&
    acknowledgedAt >= issuedAt &&
    acknowledgedAt <= checkedAt
  );
}
