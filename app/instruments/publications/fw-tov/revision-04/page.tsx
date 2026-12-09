import { notFound } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { TovPublicationView } from "@/components/french-ward/transaction-overview/TovPublicationView";
import { currentRoomTov, resolveRoomTov, tovReader } from "@/domains/instruments/studio-room/releasedPublication";
import RoomReturn from "../../../../studio-room/[reference]/RoomReturn";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function InstitutionalTov({ searchParams }: {
  searchParams: Promise<{ studioRoom?: string }>;
}) {
  const principal = await getPrincipal();
  const source = currentRoomTov();
  if (!principal || !source || !await resolveRoomTov(source.publicationHash, principal)) notFound();
  return <main>
    <RoomReturn reference={(await searchParams).studioRoom} readerPath={tovReader} principal={principal} />
    <TovPublicationView html={source.html} publicationRevision={source.publicationRevision} />
  </main>;
}
