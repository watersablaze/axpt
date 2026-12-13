import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { edition04 } from "@/domains/institutions/french-ward/profileEdition04/composition";
import { prisma } from "@/infrastructure/db/prisma";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { projectDocumentaryCollection } from "@/domains/institutions/french-ward/profileEdition04/documentaryCollection";
import Edition04Profile from "@/components/french-ward/profile/edition-04/Edition04Profile";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "French-Ward Institutional Profile · Edition 04",
  robots: { index: false, follow: false },
};

export default async function Edition04Page() {
  const principal = await getPrincipal();
  if (!principal) redirect("/login?next=" + encodeURIComponent(edition04.path));

  const access = await resolveInstitutionalAccessWithClient({
    client: prisma,
    identity: { userId: principal.userId, email: principal.email },
    ...edition04.resource,
    action: "VIEW",
  });
  if (!access.allowed) notFound();

  const documents = await projectDocumentaryCollection(atelierPrisma, principal);
  return <Edition04Profile documents={documents} />;
}
