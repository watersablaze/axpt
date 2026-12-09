import SupportingFiles from "../../../review/[id]/[edition]/SupportingFiles";
import { listEditionArtifacts } from "@/domains/instruments/studio-room/artifactBindings";
import { notFound } from "next/navigation";
import { requireAtelierOperator } from "../../../../admin/instruments/atelier/operator";
import { getEdition } from "@/domains/instruments/atelier/commands";
import { atelierPrisma } from "@/domains/instruments/atelier/db";
import { readNativePayload } from "@/domains/instruments/atelier/nativeContent";
import { atelierEditionNumber, atelierWorkspace } from "@/domains/instruments/atelier/paths";
import DocumentDesk from "../../../review/[id]/[edition]/DocumentDesk";
import NativePublication from "../../../review/[id]/[edition]/NativePublication";
import ArpOrientation from "../../../review/[id]/[edition]/ArpOrientation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Administrator presentation preview | AXPT", robots: { index: false, follow: false } };

export default async function PresentationPreview({ params }: { params: Promise<{ id: string; edition: string }> }) {
  await requireAtelierOperator();
  const { id, edition } = await params;
  const number = atelierEditionNumber(edition);
  if (!number) notFound();
  const record = await getEdition(atelierPrisma, id, number);
  if (!record || (!record.publication && !record.document)) notFound();

  const pdfHref = record.document ? atelierWorkspace(id, number, "/preview/pdf") : undefined;
  const previewBack = atelierWorkspace(id, number, record.publication ? "/compose" : "");
  if (record.instrument.reference === "FWI-26-RP-PO" && number === 1 && pdfHref) {
    return <><a href={previewBack}>Exit administrator preview</a><ArpOrientation publicationHref={pdfHref} /></>;
  }
  const files = await listEditionArtifacts(atelierPrisma, record.version.id);
  const supportingFiles = <SupportingFiles files={files} href={artifact => atelierWorkspace(id, number, "/artifacts/" + artifact)} />;
  if (record.publication) {
    return <NativePublication supportingFiles={supportingFiles} content={readNativePayload(record.publication)} profile={record.publication.profile}
      pdfHref={pdfHref} previewBack={previewBack} />;
  }
  return <DocumentDesk supportingFiles={supportingFiles} title={record.instrument.title} origin={record.origin.displayName}
    reference={record.instrument.reference} edition={number} pdfHref={pdfHref} previewBack={previewBack} />;
}
