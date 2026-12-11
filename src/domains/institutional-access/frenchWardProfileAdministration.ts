import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "../auth/permissions";
import type { Principal } from "../auth/types";
import { projectFrenchWardInstitutionalProfile } from "../institutions/french-ward/projectFrenchWardInstitutionalProfile";

export const FW_PROFILE_ADMIN_PATH = "/french-ward/institutional-admin";
export const FW_PROFILE_ADMIN_PERMISSION = PERMISSIONS.FW_PROFILE_ACCESS_ADMIN;
export const FW_PROFILE_ADMIN_ROLE = "FRENCH_WARD_INSTITUTIONAL_ADMIN";

export function currentFrenchWardProfileResource() {
  const profile = projectFrenchWardInstitutionalProfile();
  return { scope: "PROFILE_VIEW" as const, resourceReference: profile.reference, resourceVersion: profile.version };
}

export function isCurrentFrenchWardProfile(resource?: {
  scope: string; resourceReference: string; resourceVersion: number;
}) {
  const profile = currentFrenchWardProfileResource();
  return Boolean(resource && resource.scope === profile.scope &&
    resource.resourceReference === profile.resourceReference && resource.resourceVersion === profile.resourceVersion);
}

export function broadInstitutionalAccess(actor: Principal) {
  return actor.permissions.includes(PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE);
}

export function institutionalOperatorWhere(actor: Principal, allowProfile: boolean) {
  if (!actor.userId) return null;
  const broad = broadInstitutionalAccess(actor);
  if (!broad && (!allowProfile || !actor.permissions.includes(FW_PROFILE_ADMIN_PERMISSION))) return null;
  const key = broad ? PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE : FW_PROFILE_ADMIN_PERMISSION;
  return {
    id: actor.userId,
    ...(!broad && {
      email: actor.email,
      frenchWardGoverningOfficer: {
        is: { reference: "FW-GOV-002", status: "ACTIVE", endedAt: null, recognizedAt: { lte: new Date() } },
      },
    }),
    userRoles: {
      some: { isActive: true, revokedAt: null, role: { rolePermissions: { some: { permission: { key } } } } },
    },
  };
}

export async function canAdministerFrenchWardProfile(client: PrismaClient, actor: Principal) {
  if (!actor.permissions.includes(FW_PROFILE_ADMIN_PERMISSION)) return false;
  const where = institutionalOperatorWhere(actor, true);
  return Boolean(where && await client.user.findFirst({ where, select: { id: true } }));
}
