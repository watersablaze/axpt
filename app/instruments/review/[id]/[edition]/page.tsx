import RoomReturn from "../../../../studio-room/[reference]/RoomReturn";
import SupportingFiles from "./SupportingFiles";
import { listEditionArtifacts } from "@/domains/instruments/studio-room/artifactBindings";
import NativePublication from "./NativePublication";
import { readNativePayload } from "@/domains/instruments/atelier/nativeContent";
import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { getEdition, isIssued, editionResource } from "@/domains/instruments/atelier/commands";
import { atelierLogin, atelierRecipient, atelierRecipientPattern } from "@/domains/instruments/atelier/paths";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import ArpOrientation from "./ArpOrientation";
import DocumentDesk from "./DocumentDesk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Institutional document review | AXPT", robots: { index: false, follow: false } };

export default async function RecipientReview({ params, searchParams }: { params: Promise<{ id: string; edition: string }>; searchParams: Promise<{ studioRoom?: string }> }) {
  const { id, edition } = await params;
  const number = Number(edition);
  const path = atelierRecipient(id, number);
  if (!atelierRecipientPattern.test(path) || edition !== String(number)) notFound();
  const actor = await getPrincipal();
  if (!actor?.userId || !actor.email) redirect(atelierLogin(id, number));
  const access = await resolveInstitutionalAccessWithClient({
    client: prisma, identity: actor, ...editionResource(id, number), action: "VIEW",
  });
  if (!access.allowed) notFound();
  const record = await getEdition(prisma, id, number);
  if (!record || !isIssued(record) || (record.instrument.reference === "FW-PROFILE-2026-001" && number === 4)) notFound();
  const back = <RoomReturn reference={(await searchParams).studioRoom} readerPath={path} principal={actor} />;
  if (record.instrument.reference === "FWI-26-RP-PO" && record.version.number === 1) {
    return <>{back}<ArpOrientation publicationHref={path + "/pdf"} /></>;
  }

  const files = (await listEditionArtifacts(prisma, record.version.id))
    .filter(item => item.sealedAt?.getTime() === record.version.issuedAt?.getTime());
  const supportingFiles = <SupportingFiles files={files} href={artifact => path + "/artifacts/" + artifact} />;
  if (record.publication) {
    return <>{back}<NativePublication supportingFiles={supportingFiles} content={readNativePayload(record.publication)} profile={record.publication.profile} pdfHref={path + "/pdf"} /></>;
  }

  return <>{back}<DocumentDesk supportingFiles={supportingFiles} title={record.instrument.title} origin={record.origin.displayName}
    reference={record.instrument.reference} edition={number} pdfHref={record.document ? path + "/pdf" : undefined} /></>;
}
