import { assertLoeRuntimeEnabled } from "@/domains/institutions/french-ward/commercial/loe/loeRuntimeBoundary";
import type { PrismaClient } from "@prisma/client";

export type InstitutionalAccessScope =
  | "PROFILE_VIEW"
  | "SOURCE_AUTHORITY_VIEW"
  | "SUPPORTING_DOCUMENT_VIEW"
  | "LOI_INTAKE_ACCESS";

export type InstitutionalAccessAction =
  | "VIEW"
  | "VIEW_FORM"
  | "SUBMIT_INTAKE";

type AccessClient = Pick<
  PrismaClient,
  "institutionalAccessGrant"
>;

export type InstitutionalAccessIdentity = {
  userId: string;
  email: string;
};

export function institutionalScopeAllowsAction(
  scope: InstitutionalAccessScope,
  action: InstitutionalAccessAction,
): boolean {
  return (
    (["PROFILE_VIEW", "SOURCE_AUTHORITY_VIEW", "SUPPORTING_DOCUMENT_VIEW"].includes(scope) && action === "VIEW") ||
    (scope === "LOI_INTAKE_ACCESS" &&
      (action === "VIEW_FORM" || action === "SUBMIT_INTAKE"))
  );
}

/**
 * identity must come from a server-verified identity source:
 * either the canonical authenticated principal or an exact,
 * server-verified recipient invitation credential.
 *
 * Resource reference, version, scope, action and optional grantId
 * must come from server-owned consumer configuration, never
 * request-body claims.
 *
 * This resolver performs no writes and grants no ARP authority.
 * Mutation consumers must coordinate this check with their write
 * and grant revocation through the shared transaction contract.
 */
export async function resolveInstitutionalAccessWithClient(params: {
  client: AccessClient;
  identity: InstitutionalAccessIdentity;
  scope: InstitutionalAccessScope;
  action: InstitutionalAccessAction;
  resourceReference: string;
  resourceVersion: number;
  now?: Date;
  /** Optional server-owned exact grant binding for an invitation view. */
  grantId?: string;
}) {
  const now = params.now ?? new Date();
  const email = params.identity.email.trim().toLowerCase();

  if (
    !params.identity.userId ||
    !email ||
    !params.resourceReference.trim() ||
    !Number.isInteger(params.resourceVersion) ||
    params.resourceVersion <= 0 ||
    !Number.isFinite(now.getTime()) ||
    !institutionalScopeAllowsAction(params.scope, params.action)
  ) {
    return { allowed: false, reason: "ACCESS_DENIED" } as const;
  }

  const grant = await params.client.institutionalAccessGrant.findFirst({
    where: {
      ...(params.grantId ? { id: params.grantId } : {}),
      // Standalone grants retain their existing policy. Dossier-issued LOI
      // grants require a linked, live dossier with the same recipient identity.
      ...(params.scope === "LOI_INTAKE_ACCESS" ? {
        AND: [
          { OR: [
            { buyerDossierLoi: { is: null } },
            { buyerDossierLoi: { is: {
              recipientUserId: params.identity.userId, recipientEmail: email,
              recipient: { email }, revokedAt: null, expiresAt: { gt: now },
            } } },
          ] },
          { OR: [
            { request: { decisionPolicy: null } },
            { request: { decisionPolicy: { not: "BUYER_DOSSIER_LOI_ACCESS_V1" } } },
            { buyerDossierLoi: { isNot: null } },
          ] },
        ],
      } : {}),
      recipientUserId: params.identity.userId,
      recipientEmail: email,
      scope: params.scope,
      resourceReference: params.resourceReference,
      resourceVersion: params.resourceVersion,
      issuedAt: { lte: now },
      expiresAt: { gt: now },
      revokedAt: null,
      recipient: {
        email,
      },
      request: {
        status: "APPROVED",
        requesterEmail: email,
        scope: params.scope,
        resourceReference: params.resourceReference,
        resourceVersion: params.resourceVersion,
      },
    },
    orderBy: [
      { issuedAt: "desc" },
      { id: "asc" },
    ],
    select: {
      id: true,
      requestId: true,
      recipientUserId: true,
      scope: true,
      resourceReference: true,
      resourceVersion: true,
      expiresAt: true,
    },
  });

  if (!grant) {
    return { allowed: false, reason: "ACCESS_DENIED" } as const;
  }

  return {
    allowed: true,
    action: params.action,
    grant,
  } as const;
}

/** No expansion of generic scope/action eligibility. */
export async function resolveLoeInstitutionalAccessWithClient(_params: unknown): Promise<never> {
  assertLoeRuntimeEnabled();
  throw new Error("LOE_PURPOSE_SPECIFIC_ENTRY_UNAVAILABLE");
}

/** Offline query mapping only. Never a substitute for persisted identity verification. */
export function mapLoeExactGrantWhere(input: Readonly<{
  grantId:string; requestId:string; recipientUserId:string; email:string; now:Date;
}>) {
  if ([input.grantId,input.requestId,input.recipientUserId,input.email].some(v=>typeof v!=="string"||!v||v.trim()!==v) || input.email!==input.email.toLowerCase() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) || !(input.now instanceof Date) || !Number.isFinite(input.now.getTime())) throw new Error("LOE_ACCESS_DENIED");
  const resource = {scope:"LOE_INTAKE_ACCESS",resourceReference:"french-ward:loe-intake:v1",resourceVersion:1} as const;
  return {id:input.grantId,requestId:input.requestId,recipientUserId:input.recipientUserId,recipientEmail:input.email,
    ...resource,issuedAt:{lte:input.now},expiresAt:{gt:input.now},revokedAt:null,
    recipient:{id:input.recipientUserId,email:input.email},
    request:{id:input.requestId,requesterEmail:input.email,status:"APPROVED",decidedAt:{lte:input.now},decidedByUserId:{not:null},...resource}
  } satisfies import("@axpt/source-authority-join").Prisma.InstitutionalAccessGrantWhereInput;
}
