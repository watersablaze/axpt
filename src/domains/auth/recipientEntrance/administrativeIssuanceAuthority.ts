import type {
  RecipientEntranceTransactionClient,
} from "./transactionalAdapter";

import { PERMISSIONS } from "../permissions";

export type AdministrativeIssuanceAuthority = Readonly<{
  userId: string;
  sessionId: string;
}>;

export async function confirmAdministrativeIssuanceAuthority(
  tx: RecipientEntranceTransactionClient,
  authority: AdministrativeIssuanceAuthority,
): Promise<boolean> {
  if (!authority.userId || !authority.sessionId) {
    return false;
  }

  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT s.id
    FROM public."Session" s
    JOIN public."UserRole" ur
      ON ur."userId" = s."userId"
    JOIN public."Role" r
      ON r.id = ur."roleId"
    JOIN public."RolePermission" rp
      ON rp."roleId" = r.id
    JOIN public."Permission" p
      ON p.id = rp."permissionId"
    WHERE s.id = ${authority.sessionId}
      AND s."userId" = ${authority.userId}
      AND s.status = 'active'
      AND s."endedAt" IS NULL
      AND s."invalidatedAt" IS NULL
      AND s."expiresAt" > clock_timestamp()
      AND s."authenticationMethod" <> 'RECIPIENT_EMAIL_LINK'
      AND ur."isActive" = true
      AND ur."revokedAt" IS NULL
      AND p.key = ${PERMISSIONS.SYSTEM_MANAGE_AUTH}
    ORDER BY ur.id, rp.id
    FOR SHARE OF s, ur, r, rp, p
  `;

  return rows.length > 0;
}
