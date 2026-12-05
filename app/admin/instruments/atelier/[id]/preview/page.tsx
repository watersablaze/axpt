import Link from "next/link";
import { notFound } from "next/navigation";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import { getEdition } from "@/domains/instruments/atelier/commands";
import { maxDocumentBytes } from "@/domains/instruments/atelier/document";
import { atelierEditionNumber, atelierWorkspace } from "@/domains/instruments/atelier/paths";
import { requireAtelierOperator } from "../../operator";
import styles from "../../atelier.module.css";
import { admit } from "../actions";
import SelectDocument from "./SelectDocument";

export default async function EditionPreview({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ status?: string; edition?: string }>;
}) {
  await requireAtelierOperator();
  const [{ id }, { status, edition: requestedEdition }] = await Promise.all([params, searchParams]);
  const number = atelierEditionNumber(requestedEdition);
  if (!number) notFound();
  const edition = await getEdition(prisma, id, number);
  if (!edition) notFound();
  const workspace = atelierWorkspace(id, number);
  const pdfPath = atelierWorkspace(id, number, "/preview/pdf");

  return (
    <main className={styles.workspace}>
      <Link href={workspace}>Instrument Workspace</Link>
      <h1>{edition.instrument.title}</h1>
      <p>{edition.instrument.reference} · Edition {String(number).padStart(2, "0")} · {edition.origin.displayName}</p>
      {status === "admit" && <p role="status">Admission failed. Reload the workspace to check for an admitted edition. If empty, select the same PDF and retry.</p>}
      {edition.document ? (
        <>
          <p>Admitted edition</p>
          <a href={pdfPath} target="_blank" rel="noreferrer">Open admitted PDF</a>
          <iframe src={pdfPath} title="Admitted edition PDF" />
        </>
      ) : edition.version.status === "DRAFT" && edition.instrument.status === "DRAFT" ? (
        <SelectDocument admit={admit.bind(null, id, number)} maxBytes={maxDocumentBytes} />
      ) : <p>No admitted document is available.</p>}
    </main>
  );
}
