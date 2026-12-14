import Link from "next/link";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { isAdmin } from "@/domains/auth/isAdmin";
import { broadInstitutionalAccess } from "@/domains/institutional-access/frenchWardProfileAdministration";
import { InstitutionalAccessRegister } from "./InstitutionalAccessRegister";

export const dynamic = "force-dynamic";

export default async function InstitutionalAccessAdminPage({ searchParams }: {
  searchParams?: Promise<{ requestId?: string }>;
}) {
  const actor = await getPrincipal();
  return <>
    {actor && isAdmin(actor) && broadInstitutionalAccess(actor) &&
      <Link href="/french-ward/institutional-admin/documents">Edition 04 documentary administration</Link>}
    <InstitutionalAccessRegister scoped={false} searchParams={searchParams} />
  </>;
}
