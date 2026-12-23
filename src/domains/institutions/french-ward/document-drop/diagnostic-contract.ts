export const receptionDenials=[
  "INVITATION_STANDING_DENIED",
  "INSTITUTION_CAPACITY_EXHAUSTED",
  "AGGREGATE_CAPACITY_EXHAUSTED",
  "BACKLOG_AGE_SUSPENDED",
  "CAPACITY_STATE_UNAVAILABLE",
] as const;
export type ReceptionDenial=(typeof receptionDenials)[number];
export type CapacityDecision="ALLOWED"|ReceptionDenial;
export const receptionOperations=["check","reserve","finalize","issue","reconcile"] as const;
export type ReceptionOperation=(typeof receptionOperations)[number];
export class ReceptionDenied extends Error {
  constructor(readonly classification:ReceptionDenial,message:string){super(message);}
}
export function isReceptionDenial(value:unknown):value is ReceptionDenial {
  return receptionDenials.some(code=>code===value);
}
export function isReceptionOperation(value:unknown):value is ReceptionOperation {
  return receptionOperations.some(op=>op===value);
}
export function classifyReceptionFailure(error:unknown):ReceptionDenial {
  return error instanceof ReceptionDenied&&isReceptionDenial(error.classification)
    ?error.classification:"CAPACITY_STATE_UNAVAILABLE";
}
