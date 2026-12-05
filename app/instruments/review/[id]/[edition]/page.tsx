import NativePublication from "./NativePublication";
import { readNativePayload } from "@/domains/instruments/atelier/nativeContent";
import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { resolveInstitutionalAccessWithClient } from "@/domains/institutional-access/resolveInstitutionalAccessWithClient";
import { getEdition, isIssued, editionResource } from "@/domains/instruments/atelier/commands";
import { atelierLogin, atelierRecipient, atelierRecipientPattern } from "@/domains/instruments/atelier/paths";
import { atelierPrisma as prisma } from "@/domains/instruments/atelier/db";
import ArpOrientation from "./ArpOrientation";
import styles from "./review.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Institutional document review | AXPT", robots: { index: false, follow: false } };

export default async function RecipientReview({ params }: { params: Promise<{ id: string; edition: string }> }) {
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
  if (!record || !isIssued(record)) notFound();
  if (record.instrument.reference === "FWI-26-RP-PO" && record.version.number === 1) {
    return <ArpOrientation publicationHref={path + "/pdf"} />;
  }

  if (record.publication) {
    return <main><NativePublication content={readNativePayload(record.publication)} profile={record.publication.profile} pdfHref={path + "/pdf"} /></main>;
  }

  return (
    <main className={styles.review}>
      <p>{record.instrument.reference} · Edition {String(number).padStart(2, "0")}</p>
      <h1>{record.instrument.title}</h1>
      <p>{record.origin.displayName}</p>
      <a href={path + "/pdf"}>Open PDF</a>
      <iframe src={path + "/pdf"} title="Issued instrument edition PDF" />
    </main>
  );
}
