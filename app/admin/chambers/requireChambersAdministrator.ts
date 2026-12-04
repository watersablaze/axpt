import { notFound } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";
import { getSessionFromCookie } from "@/lib/auth/session";

export async function requireChambersAdministrator() {
  const session = await getSessionFromCookie();
  const principal = await getPrincipal();
  if (!session?.persistedSessionId || !principal ||
      principal.userId !== session.userId || principal.sessionId !== session.persistedSessionId ||
      !isAdmin(principal) || !principal.permissions.includes(PERMISSIONS.SYSTEM_MANAGE_AUTH)) {
    notFound();
  }
  return principal;
}
