import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { prisma } from "@/infrastructure/db/prisma";
import { canAdministerFrenchWardProfile } from "@/domains/institutional-access/frenchWardProfileAdministration";
import { projectFrenchWardInstitutionalProfile } from "@/domains/institutions/french-ward/projectFrenchWardInstitutionalProfile";
import { FrenchWardInstitutionalProfileView } from "@/components/french-ward/profile/FrenchWardInstitutionalProfileView";

export const dynamic = "force-dynamic";
export const metadata = { title: "French-Ward · Institutional Profile Preview", robots: { index: false, follow: false } };

export default async function FrenchWardInstitutionalPreview() {
  const principal = await getPrincipal();
  if (!principal) redirect("/login?next=%2Ffrench-ward%2Finstitutional-admin%2Fpreview");
  if (!await canAdministerFrenchWardProfile(prisma, principal)) notFound();
  return <main>
    <Link href="/french-ward/institutional-admin">← Institutional Access Register</Link>
    <FrenchWardInstitutionalProfileView profile={projectFrenchWardInstitutionalProfile()} mode="workspace" />
  </main>;
}
