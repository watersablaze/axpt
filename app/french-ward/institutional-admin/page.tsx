import { InstitutionalAccessRegister } from "../../admin/institutional-access/InstitutionalAccessRegister";

export const dynamic = "force-dynamic";
export default function FrenchWardInstitutionalAdminPage({ searchParams }: {
  searchParams?: Promise<{ requestId?: string }>;
}) {
  return <InstitutionalAccessRegister scoped searchParams={searchParams} />;
}
