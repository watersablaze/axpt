import { notFound } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { isAdmin } from "@/domains/auth/isAdmin";
import { PERMISSIONS } from "@/domains/auth/permissions";

export async function requireAtelierOperator() {
  const actor = await getPrincipal();
  if (!actor || !isAdmin(actor) || !actor.permissions.includes(PERMISSIONS.INSTITUTIONAL_ACCESS_MANAGE)) notFound();
  return actor;
}

export function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}
