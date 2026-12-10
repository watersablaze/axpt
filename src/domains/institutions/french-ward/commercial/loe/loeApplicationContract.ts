/** Offline application contract specimen. Not an authorization service or route. */
export type NominationInput = Readonly<{memberId:string;recipientName:string;recipientEmail:string;recipientPosition:string}>;
export type QualifiedMember = Readonly<{id:string;bindingId:string;instrumentId:string;state:string;effectiveAt:number|null;revokedAt:number|null}>;
export type OriginationContext = Readonly<{actorUserId:string;bindingId:string;instrumentId:string;purpose:string;now:number}>;
function fail(code:string):never {throw new Error(code)}
function field(v:unknown,max:number):string {
  if(typeof v!=="string" || /[\u0000-\u001f\u007f]/.test(v)) fail("INVALID_FIELD");
  const s=v.trim(); if(!s||s.length>max) fail("INVALID_FIELD"); return s;
}
export function parseNomination(raw:unknown):NominationInput {
  if(!raw || typeof raw!=="object" || Array.isArray(raw)) fail("INVALID_BODY");
  const r=raw as Record<string,unknown>;
  if(Object.keys(r).sort().join(",")!=="memberId,recipientEmail,recipientName,recipientPosition") fail("INVALID_KEYS");
  const memberId=field(r.memberId,200);
  if(/^(asset|royal)-\d+$/.test(memberId)) fail("DISPLAY_ID");
  const recipientEmail=field(r.recipientEmail,254).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) fail("INVALID_EMAIL");
  return {memberId,recipientName:field(r.recipientName,120),recipientEmail,recipientPosition:field(r.recipientPosition,180)};
}
/** Context and member MUST come from a separately qualified server resolver, never HTTP body. */
export function prepareNomination(raw:unknown, member:QualifiedMember, ctx:OriginationContext) {
  const input=parseNomination(raw);
  if(!ctx.actorUserId||!ctx.bindingId||!ctx.instrumentId||!ctx.purpose||!Number.isFinite(ctx.now)) fail("INVALID_CONTEXT");
  if(member.id!==input.memberId||member.bindingId!==ctx.bindingId||member.instrumentId!==ctx.instrumentId) fail("MEMBER_SCOPE");
  if(member.state!=="ACTIVE"||member.effectiveAt===null||!Number.isFinite(member.effectiveAt)||member.effectiveAt>ctx.now||member.revokedAt!==null) fail("MEMBER_STANDING");
  return {...input,nominatorUserId:ctx.actorUserId,purpose:ctx.purpose,state:"NOMINATED" as const};
}
export type ReviewRecord = Readonly<{id:string;reference:string;memberId:string;recipientName:string;recipientEmail:string;recipientPosition:string;state:string}>;
/** Input rows must already be filtered by qualified FW read authority. No action authority inferred. */
export function approvalRow(n:ReviewRecord) {
  if(!["NOMINATED","UNDER_REVIEW","AUTHORIZED","DECLINED","WITHDRAWN"].includes(n.state)) fail("INVALID_STATE");
  return {id:n.id,reference:n.reference,memberId:n.memberId,recipientName:n.recipientName,recipientEmail:n.recipientEmail,recipientPosition:n.recipientPosition,state:n.state,reviewPending:["NOMINATED","UNDER_REVIEW"].includes(n.state)};
}
/** UI transport intent only; no mutation, no credential, no permission decision. */
export function parseReviewIntent(raw:unknown) {
  if(!raw||typeof raw!=="object"||Array.isArray(raw)) fail("INVALID_BODY");
  const r=raw as Record<string,unknown>;
  if(Object.keys(r).sort().join(",")!=="decision,nominationId") fail("INVALID_KEYS");
  if(r.decision!=="APPROVE_AND_ISSUE"&&r.decision!=="DECLINE") fail("INVALID_DECISION");
  return {nominationId:field(r.nominationId,200),decision:r.decision};
}

/** Browser projections contain no credential, grant or confidential submission. */
type LoeMilestoneSource = Readonly<{ reference: string; occurredAt: Date }>;
type LoeMilestone = Readonly<{ reference: string; occurredAt: string }>;

export type KomaasLoeReceipt = Readonly<{
  nomination: LoeMilestone;
  invitation: LoeMilestone | null;
  submission: LoeMilestone | null;
  nominationState?: string;
  invitationStatus?: "REVOKED" | "EXPIRED";
}>;

/** Project only milestones already matched to the same nomination on the server. */
export function projectKomaasLoeReceipt(source: {
  nomination: LoeMilestoneSource;
  invitation: LoeMilestoneSource | null;
  submission: LoeMilestoneSource | null;
}): KomaasLoeReceipt {
  const { nomination, invitation, submission } = source;
  if (
    (invitation && invitation.occurredAt < nomination.occurredAt) ||
    (submission && (!invitation || submission.occurredAt < invitation.occurredAt))
  ) {
    throw new Error("LOE_RECEIPT_SEQUENCE_INVALID");
  }

  const project = ({ reference, occurredAt }: LoeMilestoneSource): LoeMilestone => ({
    reference,
    occurredAt: occurredAt.toISOString(),
  });

  return {
    nomination: project(nomination),
    invitation: invitation ? project(invitation) : null,
    submission: submission ? project(submission) : null,
  };
}

export type KomaasLoeMatter = Readonly<{
  memberId: string;
  displayEntryId: string;
  displayName: string;
  status: string;
  canNominate: boolean;
  receipts?: readonly KomaasLoeReceipt[];
}>;
export type LoeReviewRow = ReturnType<typeof approvalRow> & {
  directOrigination?: boolean;
  nominatorName?: string;
  institutionName?: string;
  invitation?: { reference: string; status: string; deliveryAccepted?: boolean; canRetry?: boolean };
  submissionReference?: string;
};

/** Resolve an explicitly server-projected presentation binding; never infer identity from a label. */
export function matterForDisplayEntry(rows: readonly KomaasLoeMatter[], displayEntryId: string): KomaasLoeMatter | null {
  const matches=rows.filter(row=>row.displayEntryId===displayEntryId);
  if(matches.length!==1 || !matches[0].memberId || /^(asset|royal)-\d+$/.test(matches[0].memberId)) return null;
  return matches[0];
}

export const KOMAAS_COMMERCIAL_INTRODUCTION_STREAM = "KOMAAS_COMMERCIAL_INTRODUCTION";
