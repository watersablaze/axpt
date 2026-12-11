import { InstitutionalAccessRegister } from "./InstitutionalAccessRegister";

export const dynamic = "force-dynamic";

export default function InstitutionalAccessAdminPage({ searchParams }: {
  searchParams?: Promise<{ requestId?: string }>;
}) {
  return <InstitutionalAccessRegister scoped={false} searchParams={searchParams} />;
}
