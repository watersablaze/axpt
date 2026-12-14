import { issuedStudioProfile04 } from "@/domains/institutions/french-ward/profileEdition04/studioPublication";
import { findStudioRoom, roomLibrary } from "@/domains/instruments/studio-room/room";
import RoomReturn from "../../../studio-room/[reference]/RoomReturn";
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

export default async function Edition04Page({ searchParams }: {
  searchParams: Promise<{ studioRoom?: string }>;
}) {
  const principal = await getPrincipal();
  const { studioRoom } = await searchParams;
  if (!principal) {
    const next = typeof studioRoom === "string" && /^[A-Z0-9][A-Z0-9-]{2,79}$/.test(studioRoom)
      ? edition04.path + "?studioRoom=" + encodeURIComponent(studioRoom) : edition04.path;
    redirect("/login?next=" + encodeURIComponent(next));
  }

  if (!await issuedStudioProfile04()) notFound();
  if (studioRoom !== undefined) {
    const room = typeof studioRoom === "string" && await findStudioRoom(studioRoom);
    if (!room || !(await roomLibrary(room, principal))?.some(item => item.readerPath === edition04.path)) notFound();
  }

  const access = await resolveInstitutionalAccessWithClient({
    client: prisma,
    identity: { userId: principal.userId, email: principal.email },
    ...edition04.resource,
    action: "VIEW",
  });
  if (!access.allowed) notFound();

  const documents = await projectDocumentaryCollection(atelierPrisma, principal);
  return <>
    <RoomReturn reference={studioRoom} readerPath={edition04.path} principal={principal} />
    <Edition04Profile documents={documents} />
  </>;
}
