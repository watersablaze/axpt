import { assertLoeRuntimeEnabled } from "../institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import type { PrismaClient } from "@prisma/client";

type InstitutionalAccessTransactionClient = Pick<
  PrismaClient,
  | "$queryRaw"
  | "user"
  | "institutionalAccessGrant"
  | "institutionalAccessEvent"
  | "transactionIntake"
>;
import type { Principal } from "../auth/types";
import {
  resolveInstitutionalAccessWithClient,
  type InstitutionalAccessIdentity,
  type InstitutionalAccessScope,
} from "./resolveInstitutionalAccessWithClient";

export class InstitutionalAccessDeniedError extends Error {
  constructor() {
    super("INSTITUTIONAL_ACCESS_DENIED");
    this.name = "InstitutionalAccessDeniedError";
  }
}

/**
 * All protected mutations and grant revocations use this same
 * recipient lock. Access is resolved again after acquiring it.
 * External side effects must run only after the transaction commits.
 */
async function lockRecipient(
  tx: InstitutionalAccessTransactionClient,
  userId: string,
) {
  await tx.$queryRaw`
    SELECT "id" FROM "User"
    WHERE "id" = ${userId}
    FOR UPDATE
  `;
}

export async function consumeInstitutionalAccessWithClient<T>(params: {
  client: PrismaClient;
  identity: InstitutionalAccessIdentity;
  scope: InstitutionalAccessScope;
  action: "SUBMIT_INTAKE";
  resourceReference: string;
  resourceVersion: number;

  /**
   * Optional server-owned exact grant binding.
   *
   * Public invitation credentials must supply this so a credential
   * cannot float across another live grant belonging to the same
   * recipient identity.
   */
  grantId?: string;

  execute: (
    tx: InstitutionalAccessTransactionClient,
  ) => Promise<{ value: T; intakeId: string; intakeReference: string }>;
}): Promise<T> {
  if (String(params.scope) === "LOE_INTAKE_ACCESS") {
    throw new InstitutionalAccessDeniedError();
  }
  return params.client.$transaction(async (tx: InstitutionalAccessTransactionClient) => {
    await lockRecipient(tx, params.identity.userId);
    if (params.scope === "LOI_INTAKE_ACCESS") {
      // Hold representative dossier parents stable when they exist.
      // Standalone governing invitations have no representative dossier.
      await tx.$queryRaw`SELECT d.id FROM "RepresentativeBuyerDossier" d
        JOIN "InstitutionalAccessGrant" g ON g.id = d."loiAccessGrantId"
        WHERE g."recipientUserId" = ${params.identity.userId}
        ORDER BY d.id FOR SHARE OF d`;

      if (params.grantId) {
        // Hold the exact governing invitation stable through submission.
        // Grant revocation / invitation invalidation must serialize against
        // the protected intake write.
        await tx.$queryRaw`SELECT i.id FROM "FrenchWardLoiInvitation" i
          WHERE i."grantId" = ${params.grantId}
          FOR SHARE OF i`;
      }
    }

    const now = new Date();
    const access = await resolveInstitutionalAccessWithClient({
      client: tx,
      identity: params.identity,
      scope: params.scope,
      action: params.action,
      resourceReference: params.resourceReference,
      resourceVersion: params.resourceVersion,
      grantId: params.grantId,
      now,
    });

    if (!access.allowed) {
      throw new InstitutionalAccessDeniedError();
    }

    const result = await params.execute(tx);

    await tx.institutionalAccessGrant.update({
      where: { id: access.grant.id },
      data: {
        lastAccessAt: now,
      },
    });

    await tx.institutionalAccessGrant.updateMany({
      where: { id: access.grant.id, firstAccessAt: null },
      data: { firstAccessAt: now },
    });

    await tx.institutionalAccessEvent.create({
      data: {
        requestId: access.grant.requestId,
        grantId: access.grant.id,
        type: "INTAKE_SUBMITTED",
        actorUserId: params.identity.userId,
        occurredAt: now,
        metadata: {
          action: params.action,
          resourceReference: params.resourceReference,
          resourceVersion: params.resourceVersion,
          intakeId: result.intakeId,
          intakeReference: result.intakeReference,
        },
      },
    });

    return result.value;
  });
}

export async function revokeInstitutionalAccessWithClient(params: {
  client: PrismaClient;
  actor: Principal;
  grantId: string;
  reason: string;
  /** Optional server-owned scope restriction for a consumer interface. */
  expectedScope?: InstitutionalAccessScope | "STUDIO_ROOM_VIEW";
}) {
  if (
    !params.actor.userId ||
    !params.actor.permissions.some(
      (permission) => permission === "INSTITUTIONAL_ACCESS_MANAGE",
    )
  ) {
    throw new Error("MISSING_PERMISSION:INSTITUTIONAL_ACCESS_MANAGE");
  }

  const reason = params.reason.trim();
  if (!params.grantId.trim() || !reason) {
    throw new Error("GRANT_AND_REVOCATION_REASON_REQUIRED");
  }

  return params.client.$transaction(async (tx: InstitutionalAccessTransactionClient) => {
    const operator = await tx.user.findFirst({
      where: {
        id: params.actor.userId,
        userRoles: {
          some: {
            isActive: true,
            revokedAt: null,
            role: {
              rolePermissions: {
                some: {
                  permission: { key: "INSTITUTIONAL_ACCESS_MANAGE" },
                },
              },
            },
          },
        },
      },
      select: { id: true },
    });
    if (!operator) {
      throw new Error("MISSING_PERMISSION:INSTITUTIONAL_ACCESS_MANAGE");
    }

    const grant = await tx.institutionalAccessGrant.findUnique({
      where: { id: params.grantId },
      select: { recipientUserId: true, scope: true },
    });

    if (!grant) throw new Error("INSTITUTIONAL_ACCESS_GRANT_NOT_FOUND");
    // LOE revocation requires its own action competence and invitation coordination.
    if (String(grant.scope) === "LOE_INTAKE_ACCESS") throw new InstitutionalAccessDeniedError();
    if (params.expectedScope && String(grant.scope) !== params.expectedScope) {
      throw new Error("ACCESS_GRANT_SCOPE_MISMATCH");
    }

    await lockRecipient(tx, grant.recipientUserId);

    const current = await tx.institutionalAccessGrant.findUnique({
      where: { id: params.grantId },
      select: { id: true, requestId: true, revokedAt: true },
    });

    if (!current) throw new Error("INSTITUTIONAL_ACCESS_GRANT_NOT_FOUND");
    if (current.revokedAt) return current;

    const now = new Date();
    const revoked = await tx.institutionalAccessGrant.update({
      where: { id: current.id },
      data: { revokedAt: now },
      select: { id: true, requestId: true, revokedAt: true },
    });

    await tx.institutionalAccessEvent.create({
      data: {
        requestId: current.requestId,
        grantId: current.id,
        type: "REVOKED",
        actorUserId: params.actor.userId,
        reason,
        occurredAt: now,
      },
    });

    return revoked;
  }, {
    maxWait: 10000,
    timeout: 30000,
  });
}

/** Dedicated disabled entry point; never change generic LOI callback/event ordering. */
export async function consumeLoeInstitutionalAccessWithClient(_params: unknown): Promise<never> {
  assertLoeRuntimeEnabled();
  throw new Error("LOE_PURPOSE_SPECIFIC_ENTRY_UNAVAILABLE");
}

/** Offline canonical access-event and usage mapping; no delegate calls. */
export function mapLoeAcceptanceAccess(input: Readonly<{
  accessEventId:string; submissionId:string; reference:string; requestId:string;
  grantId:string; recipientUserId:string; email:string; now:Date; firstAccessAt:Date|null;
}>) {
  const {accessEventId,submissionId,reference,requestId,grantId,recipientUserId,email,now,firstAccessAt}=input;
  if ([accessEventId,submissionId,reference,requestId,grantId,recipientUserId,email].some(v=>typeof v!=="string"||!v||v.trim()!==v) || email!==email.toLowerCase() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !(now instanceof Date)||!Number.isFinite(now.getTime()) || (firstAccessAt!==null && (!(firstAccessAt instanceof Date)||!Number.isFinite(firstAccessAt.getTime())||firstAccessAt>now))) throw new Error("INVALID_LOE_ACCESS_ACCEPTANCE");
  const resource={scope:"LOE_INTAKE_ACCESS",resourceReference:"french-ward:loe-intake:v1",resourceVersion:1} as const;
  const event={id:accessEventId,requestId,grantId,actorUserId:recipientUserId,type:"INTAKE_SUBMITTED",occurredAt:now,metadata:{action:"SUBMIT_INTAKE",resourceReference:resource.resourceReference,resourceVersion:1,intakeKind:"FW_LOE",intakeId:submissionId,intakeReference:reference}} satisfies import("@axpt/source-authority-join").Prisma.InstitutionalAccessEventUncheckedCreateInput;
  const where={id:grantId,requestId,recipientUserId,recipientEmail:email,...resource,issuedAt:{lte:now},expiresAt:{gt:now},revokedAt:null,firstAccessAt,OR:[{lastAccessAt:null},{lastAccessAt:{lte:now}}],request:{id:requestId,status:"APPROVED",requesterEmail:email,decidedAt:{lte:now},decidedByUserId:{not:null},...resource}} satisfies import("@axpt/source-authority-join").Prisma.InstitutionalAccessGrantWhereInput;
  const data={lastAccessAt:now,firstAccessAt:firstAccessAt??now} satisfies import("@axpt/source-authority-join").Prisma.InstitutionalAccessGrantUncheckedUpdateManyInput;
  return {event,grantTouch:{where,data}};
}

import { mapLoeSessionEvidence } from "../institutions/french-ward/commercial/loe/resolveLoeRecipientEntranceWithClient";

/** Strict source mapping for the durable verification event. This verifies
 * correspondence and digest, not the provenance of a supplied Session. */
export type LoeEventEvidence = Readonly<{reference:string;userId:string;email:string;method:string;policyVersion:string;verifiedAt:Date;digest:string;evidence:import("@axpt/source-authority-join").Prisma.InputJsonObject}>;
export function mapLoeVerifiedAccessEvent(input: Parameters<typeof mapLoeAcceptanceAccess>[0], invitationId:string, a:LoeEventEvidence) {
  const e=a.evidence;
  if(typeof e.sessionId!=="string"||typeof e.sessionStartedAt!=="string"||typeof e.sessionExpiresAt!=="string") throw new Error("LOE_EVENT_EVIDENCE_MISMATCH");
  const expected=mapLoeSessionEvidence({userId:input.recipientUserId,sessionId:e.sessionId,sessionUserId:input.recipientUserId,email:input.email,
    invitationId,requestId:input.requestId,grantId:input.grantId,accessEventId:input.accessEventId,submissionId:input.submissionId,
    verifiedAt:input.now,startedAt:new Date(e.sessionStartedAt),expiresAt:new Date(e.sessionExpiresAt),status:"active",invalidatedAt:null,endedAt:null});
  if(a.reference!==expected.reference||a.userId!==expected.userId||a.email!==expected.email||a.method!==expected.method||a.policyVersion!==expected.policyVersion||
    !(a.verifiedAt instanceof Date)||a.verifiedAt.getTime()!==input.now.getTime()||a.digest!==expected.digest||
    Object.keys(e).length!==Object.keys(expected.evidence).length||Object.entries(expected.evidence).some(([k,v])=>e[k as keyof typeof e]!==v)) throw new Error("LOE_EVENT_EVIDENCE_MISMATCH");
  const base=mapLoeAcceptanceAccess(input).event;
  return {...base,metadata:{...base.metadata,authenticationEvidenceReference:expected.reference,authenticationEvidenceDigest:expected.digest,authenticationEvidence:expected.evidence}};
}

/** Prepared canonical event-first writer. No operational caller is authorized. */
export async function writeLoeAccessEventInTransaction(
  tx: import("@axpt/source-authority-join").Prisma.TransactionClient,
  input: Parameters<typeof mapLoeAcceptanceAccess>[0],
  invitationId:string, authentication:LoeEventEvidence,
): Promise<void> {
  assertLoeRuntimeEnabled();
  await tx.institutionalAccessEvent.create({data:mapLoeVerifiedAccessEvent(input,invitationId,authentication)});
}

/** Prepared canonical conditional usage writer, in the same future transaction. */
export async function touchLoeGrantInTransaction(
  tx: import("@axpt/source-authority-join").Prisma.TransactionClient,
  input: Parameters<typeof mapLoeAcceptanceAccess>[0],
): Promise<void> {
  assertLoeRuntimeEnabled();
  const changed = await tx.institutionalAccessGrant.updateMany(mapLoeAcceptanceAccess(input).grantTouch);
  if (changed.count !== 1) throw new Error("LOE_GRANT_USAGE_CONFLICT");
}

/** Candidate LOE-specific revocation mapping. Do not require an active or
 * unexpired grant to revoke it. Exact invitation-derived linkage is required.
 * This mapping does not establish actor competence or recipient identity. */
export type LoeGrantRevocationInput = Readonly<{
  requestId:string; grantId:string; recipientUserId:string; email:string;
  actorUserId:string; invitationId:string; reason:string; now:Date;
}>;
export function mapLoeGrantRevocation(input:LoeGrantRevocationInput) {
  const {requestId,grantId,recipientUserId,email,actorUserId,invitationId,reason,now}=input;
  if([requestId,grantId,recipientUserId,email,actorUserId,invitationId,reason].some(v=>typeof v!=="string"||!v||v.trim()!==v||/[\u0000-\u001f\u007f]/.test(v))||email!==email.toLowerCase()||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!(now instanceof Date)||!Number.isFinite(now.getTime())) throw new Error("LOE_REVOCATION_INPUT_INVALID");
  const resource={scope:"LOE_INTAKE_ACCESS",resourceReference:"french-ward:loe-intake:v1",resourceVersion:1} as const;
  const where={id:grantId,requestId,recipientUserId,recipientEmail:email,...resource,revokedAt:null,issuedAt:{lte:now},request:{id:requestId,requesterEmail:email,status:"APPROVED",...resource},frenchWardLoeInvitationGrantIdBack:{is:{id:invitationId,requestId,recipientUserId,recipientEmail:email,status:"REVOKED",revokedAt:now}}} satisfies import("@axpt/source-authority-join").Prisma.InstitutionalAccessGrantWhereInput;
  const data={revokedAt:now} satisfies import("@axpt/source-authority-join").Prisma.InstitutionalAccessGrantUncheckedUpdateManyInput;
  const event={requestId,grantId,actorUserId,type:"REVOKED",reason,occurredAt:now,metadata:{invitationId,policy:"LOE_PURPOSE_SPECIFIC_REVOCATION"}} satisfies import("@axpt/source-authority-join").Prisma.InstitutionalAccessEventUncheckedCreateInput;
  return {where,data,event};
}
/** Canonical access consumer owns grant revocation. Same transaction as the
 * LOE invitation transition. No general operator or independent transaction. */
export async function revokeLoeGrantInTransaction(tx:import("@axpt/source-authority-join").Prisma.TransactionClient,input:LoeGrantRevocationInput):Promise<void> {
  assertLoeRuntimeEnabled();
  const p=mapLoeGrantRevocation(input);
  const changed=await tx.institutionalAccessGrant.updateMany({where:p.where,data:p.data});
  if(changed.count!==1) throw new Error("LOE_GRANT_REVOCATION_CONFLICT");
  await tx.institutionalAccessEvent.create({data:p.event});
}
