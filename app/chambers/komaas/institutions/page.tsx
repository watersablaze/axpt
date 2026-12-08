import { CommercialAdmissionDesk } from "./CommercialAdmissionDesk";

export const dynamic = "force-dynamic";

export default async function CommercialIntroductionsPage({ searchParams }: {
  searchParams: Promise<{ prepare?: string; record?: string; result?: string }>;
}) {
  return <CommercialAdmissionDesk query={await searchParams} />;
}
