import { notFound } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { SourceAuthorityPresentation } from "@/components/instruments/source-authority/SourceAuthorityPresentation";
import { readInstitutionalBafoula } from "@/domains/instruments/studio-room/releasedPublication";
import RoomReturn from "../../../../studio-room/[reference]/RoomReturn";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function InstitutionalBafoula({ params, searchParams }: {
  params: Promise<{ digest: string }>; searchParams: Promise<{ studioRoom?: string }>;
}) {
  const principal = await getPrincipal();
  const { digest } = await params;
  if (!principal || !/^[a-f0-9]{64}$/.test(digest)) notFound();
  const source = await readInstitutionalBafoula(principal);
  if (!source || source.digest !== digest) notFound();
  return <main>
    <RoomReturn reference={(await searchParams).studioRoom} readerPath={"/instruments/publications/bafoula/" + digest} principal={principal} />
    <SourceAuthorityPresentation projection={source.publication} />
  </main>;
}
